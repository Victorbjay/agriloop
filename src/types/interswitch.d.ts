/** Interswitch Inline Checkout SDK, loaded by the root layout. */
export {};

interface InterswitchCheckoutRequest {
  merchant_code: string;
  pay_item_id: string;
  pay_item_name: string;
  txn_ref: string;
  amount: number;
  currency: string;
  hash: string;
  cust_email: string;
  cust_name: string;
  site_redirect_url: string;
  mode: 'TEST' | 'LIVE';
  /** Called when the popup closes with a result. The result is advisory: the server requeries. */
  onComplete: (response: unknown) => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    webpayCheckout?: (request: InterswitchCheckoutRequest) => void;
  }
}
