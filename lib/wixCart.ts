// lib/wixCart.ts
import { createClient, OAuthStrategy } from "@wix/sdk";
import { currentCart } from "@wix/ecom";

const WIX_STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";

export function getWixCartClient() {
  return createClient({
    modules: { currentCart },
    auth: OAuthStrategy({
      clientId: process.env.NEXT_PUBLIC_WIX_CLIENT_ID!,
    }),
  });
}

export async function addDeliveryItemToCart(
  productId: string,
  quantity: number,
  variantId?: string
) {
  const wixClient = getWixCartClient();

  const { cart } = await wixClient.currentCart.addToCurrentCart({
    lineItems: [
      {
        catalogReference: {
          appId: WIX_STORES_APP_ID,
          catalogItemId: productId,
          ...(variantId ? { options: { variantId } } : {}),
        },
        quantity,
      },
    ],
  });

  return cart;
}