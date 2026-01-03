import { serve } from "std/server"

const MIDTRANS_SERVER_KEY = Deno.env.get('MIDTRANS_SERVER_KEY') || ""

// 1. Definisikan struktur item agar tidak menggunakan 'any'
interface CartItem {
  id: string;
  price: number;
  qty: number;
  name: string;
}

// 2. Definisikan struktur body request dari Vue
interface PaymentRequestBody {
  amount: number;
  customer_name: string;
  email: string;
  items: CartItem[];
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // 3. Berikan tipe PaymentRequestBody pada json()
    const { amount, customer_name, email, items }: PaymentRequestBody = await req.json()

    const payload = {
      transaction_details: {
        order_id: `SAM-${Date.now()}`,
        gross_amount: Math.round(amount),
      },
      customer_details: {
        first_name: customer_name,
        email: email,
      },
      // 4. TypeScript sekarang tahu bahwa 'item' adalah 'CartItem'
      item_details: items.map((item: CartItem) => ({
        id: item.id,
        price: Math.round(item.price),
        quantity: item.qty,
        name: item.name.substring(0, 50),
      })),
    }

    const authString = btoa(`${MIDTRANS_SERVER_KEY}:`)
    const response = await fetch('https://app.sandbox.midtrans.com/snap/v1/transactions', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Basic ${authString}`,
      },
      body: JSON.stringify(payload),
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error_messages ? data.error_messages[0] : "Midtrans Reject")
    }

    return new Response(JSON.stringify(data), { 
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200 
    })

  } catch (error) {
    // 5. Handle error tanpa 'any'
    const errorMessage = error instanceof Error ? error.message : "Unknown error"
    return new Response(JSON.stringify({ error: errorMessage }), { 
      status: 500, 
      headers: { ...corsHeaders, "Content-Type": "application/json" } 
    })
  }
})