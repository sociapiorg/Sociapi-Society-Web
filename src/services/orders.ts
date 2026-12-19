export type OrderLineItem = {
  name: string;
  gender: string;
  size: string;
  quantity: number;
  unit_price: number;
};

export type CreateOrderInput = {
  customer_name: string;
  phone: string;
  email?: string | null;
  country: string;
  province: string;
  city: string;
  address: string;
  postal_code: string;
  landmark?: string | null;
  cart_items: OrderLineItem[];
  subtotal: number;
  delivery: number;
  total: number;
};

export type CreateOrderResult = {
  id: string;
  order_number: string;
};

export class OrderService {
  async createOrder(input: CreateOrderInput, turnstileToken: string): Promise<CreateOrderResult> {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ...input, turnstileToken })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "The order could not be saved.");
    return { id: result.id || result.order_number, order_number: result.order_number };
  }
}

export const orderService = new OrderService();