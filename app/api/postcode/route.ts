import { NextRequest, NextResponse } from "next/server";

let cachedToken: { token: string; expiresAt: number } | null = null;
let refreshPromise: Promise<string | null> | null = null;

async function getOneMapToken(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  // Deduplicate concurrent token refreshes if multiple guests search at the exact same moment
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const email = process.env.ONEMAP_EMAIL;
      const password = process.env.ONEMAP_PASSWORD;
      if (!email || !password) {
        console.error("[postcode] Missing ONEMAP_EMAIL or ONEMAP_PASSWORD");
        return null;
      }

      const authRes = await fetch(
        "https://www.onemap.gov.sg/api/auth/post/getToken",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
          cache: "no-store",
        }
      );

      if (!authRes.ok) {
        console.warn(
          `[postcode] OneMap token request failed with status ${authRes.status}`
        );
        return null;
      }

      const authData = await authRes.json();
      const accessToken: string | undefined = authData?.access_token;
      if (!accessToken) {
        console.warn("[postcode] OneMap response missing access_token");
        return null;
      }

      // OneMap returns expiry_timestamp in Unix seconds; refresh 5 minutes before expiry
      const expirySec = Number(authData?.expiry_timestamp || 0);
      const expiresAt =
        expirySec > 0
          ? expirySec * 1000 - 5 * 60 * 1000
          : Date.now() + 2 * 86400 * 1000;

      cachedToken = { token: accessToken, expiresAt };
      return accessToken;
    } catch (err) {
      console.error("[postcode] OneMap auth error:", err);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function queryOneMap(postal: string, token: string) {
  return fetch(
    `https://www.onemap.gov.sg/api/common/elastic/search?searchVal=${postal}&returnGeom=Y&getAddrDetails=Y&pageNum=1`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
      next: { revalidate: 86400 }, // Cache each postal code result for 24 hours
    }
  );
}

export async function GET(req: NextRequest) {
  const postal = req.nextUrl.searchParams.get("postal")?.trim() || "";

  // Singapore postal codes are strictly 6 digits
  if (!/^\d{6}$/.test(postal)) {
    return NextResponse.json(
      { error: "Enter a valid 6-digit Singapore postal code." },
      { status: 400 }
    );
  }

  try {
    let token = await getOneMapToken();
    if (!token) {
      return NextResponse.json(
        { error: "Postal lookup service is temporarily unavailable." },
        { status: 503 }
      );
    }

    let res = await queryOneMap(postal, token);
    let data = res.ok ? await res.json().catch(() => null) : null;

    // Refresh token once if HTTP 401 OR OneMap returns HTTP 200 with a JSON token-expired error
    const isTokenExpiredError =
      res.status === 401 ||
      (typeof data?.error === "string" &&
        data.error.toLowerCase().includes("token"));

    if (isTokenExpiredError) {
      token = await getOneMapToken(true);
      if (token) {
        res = await queryOneMap(postal, token);
        data = res.ok ? await res.json().catch(() => null) : null;
      }
    }

    if (!res.ok || !data) {
      return NextResponse.json(
        { error: "Unable to look up postal code right now." },
        { status: 502 }
      );
    }

    const results: any[] = Array.isArray(data?.results) ? data.results : [];
    const match =
      results.find((r) => String(r.POSTAL).trim() === postal) || results[0];

    if (!match) {
      return NextResponse.json(
        { error: "Postal code not found. Please enter your address manually." },
        { status: 404 }
      );
    }

    const blockAndRoad = [match.BLK_NO, match.ROAD_NAME]
      .filter((v) => v && v !== "NIL")
      .join(" ");

    const building =
      match.BUILDING && match.BUILDING !== "NIL" ? match.BUILDING : "";

    const formattedStreet = [blockAndRoad, building].filter(Boolean).join(", ");

    return NextResponse.json({
      postalCode: match.POSTAL || postal,
      streetAddress: formattedStreet,
      building,
      latitude: match.LATITUDE ?? null,
      longitude: match.LONGITUDE ?? null,
    });
  } catch (err) {
    console.error("[postcode] Unexpected lookup error:", err);
    return NextResponse.json(
      { error: "Unable to look up postal code right now." },
      { status: 500 }
    );
  }
}