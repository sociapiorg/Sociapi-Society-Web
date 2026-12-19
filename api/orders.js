import { createClient } from "@supabase/supabase-js";
import { checkAbuse, markSubmission, validEmail, validPakistanPhone, verifyTurnstile } from "./_security.js";

const products = {
  "mens-shirt": { name: "Men's Premium Baggy T Shirt", price: 1499, sizes: ["XS", "S", "M", "L", "XL", "XXL"] },
  "womens-shirt": { name: "Women's Oversized T Shirt", price: 1499, sizes: ["XS", "S", "M", "L", "XL", "XXL"] },
  "laptop-skin": { name: "Laptop Back Skin", price: 899, sizes: ["One Size"] }
};

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed." });
  }

  const body = request.body && typeof request.body === "object" ? request.body : {};
  const token = String(body.turnstileToken || "").trim();
  if (!token) return response.status(400).json({ error: "Security verification is required." });

  const abuse = checkAbuse(request, "order");
  if (!abuse.ok) return response.status(429).json({ error: abuse.error });

  const verification = await verifyTurnstile(request, token, "sociapi-shop");
  if (!verification.ok) return response.status(400).json({ error: verification.error });

  const name = String(body.customer_name || "").trim().replace(/\s+/g, " ");
  const phone = String(body.phone || "").trim();
  const email = String(body.email || "").trim();
  const province = String(body.province || "").trim();
  const city = String(body.city || "").trim();
  const address = String(body.address || "").trim();
  if (name.length < 4 || name.split(/\s+/).length < 2) return response.status(400).json({ error: "Enter a real first and last name." });
  if (!validPakistanPhone(phone)) return response.status(400).json({ error: "Enter a valid Pakistani mobile number, such as 03XX XXXXXXX." });
  if (email && !validEmail(email)) return response.status(400).json({ error: "Enter a real email address or leave it empty." });
  if (province.length < 2) return response.status(400).json({ error: "Enter a province." });
  if (city.length < 2) return response.status(400).json({ error: "Enter a city." });
  if (address.length < 8) return response.status(400).json({ error: "Enter a complete delivery address." });

  if (!Array.isArray(body.cart_items) || body.cart_items.length === 0 || body.cart_items.length > 30) {
    return response.status(400).json({ error: "A valid cart is required." });
  }

  let subtotal = 0;
  for (const item of body.cart_items) {
    if (!item || typeof item !== "object") return response.status(400).json({ error: "A cart item is invalid." });
    const product = Object.entries(products).find(([, productData]) => productData.name === String(item.name || ""));
    if (!product) return response.status(400).json({ error: "A cart item is not available." });
    const [, productData] = product;
    if (!productData.sizes.includes(String(item.size || ""))) return response.status(400).json({ error: "A cart item size is invalid." });
    const quantity = Number(item.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) return response.status(400).json({ error: "Cart quantities must be between 1 and 10." });
    if (Number(item.unit_price) !== productData.price) return response.status(400).json({ error: "A cart price could not be verified." });
    subtotal += productData.price * quantity;
  }

  const delivery = subtotal > 0 ? 200 : 0;
  if (Number(body.subtotal) !== subtotal || Number(body.delivery) !== delivery || Number(body.total) !== subtotal + delivery) {
    return response.status(400).json({ error: "Order totals could not be verified." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return response.status(500).json({ error: "Order service is not configured." });
  }

  const orderNumber = `SOC-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const insertPayload = {
    customer_name: name,
    phone,
    email: email ? email.toLowerCase() : null,
    country: "Pakistan",
    province,
    city,
    address,
    postal_code: String(body.postal_code || "").trim(),
    landmark: String(body.landmark || "").trim() || null,
    cart_items: JSON.stringify(body.cart_items),
    subtotal,
    delivery,
    total: subtotal + delivery,
    order_number: orderNumber,
    status: "Pending",
    created_at: new Date().toISOString()
  };
  markSubmission(request, "order");
  const { error } = await supabase.from("orders").insert(insertPayload);
  if (error) return response.status(502).json({ error: "The order could not be saved. Please try again." });

  return response.status(200).json({ success: true, id: orderNumber, order_number: orderNumber });
}
