import express from "express";
import bodyParser from "body-parser";
import crypto from "crypto";
import fetch from "node-fetch";
import { Telegraf } from "telegraf";

const BOT_TOKEN = process.env.TG_BOT_TOKEN;
const CC_API_KEY = process.env.COINBASE_API_KEY;
const CC_WEBHOOK_SECRET = process.env.COINBASE_WEBHOOK_SECRET;

const bot = new Telegraf(BOT_TOKEN);
const app = express();
app.use(bodyParser.json());

const orders = new Map();

// Telegram command: /pay
bot.command("pay", async (ctx) => {
  const userId = ctx.from.id;
  const orderId = "ord_" + Date.now();

  const resp = await fetch("https://api.commerce.coinbase.com/charges", {
    method: "POST",
    headers: {
      "X-CC-Api-Key": CC_API_KEY,
      "X-CC-Version": "2018-03-22",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Crypto Payment",
      description: "Telegram Bot Order",
      pricing_type: "fixed_price",
      local_price: { amount: "5.00", currency: "USD" },
      metadata: { order_id: orderId, telegram_user: userId },
    }),
  });

  const data = await resp.json();
  const payUrl = data.data.hosted_url;
  const chargeId = data.data.id;

  orders.set(orderId, { userId, chargeId, status: "pending" });

  await ctx.reply(`Please pay here: ${payUrl}`);
});

// Coinbase Webhook
app.post("/webhook/coinbase", (req, res) => {
  const rawBody = JSON.stringify(req.body);
  const signature = req.headers["x-cc-webhook-signature"];
  const hmac = crypto
    .createHmac("sha256", CC_WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");

  if (hmac !== signature) {
    return res.status(400).send("Invalid signature");
  }

  const event = req.body.event;
  if (event.type === "charge:confirmed") {
    const orderId = event.data.metadata.order_id;
    const order = orders.get(orderId);
    if (order && order.status !== "confirmed") {
      order.status = "confirmed";
      bot.telegram.sendMessage(
        order.userId,
        "✅ Payment received! Thank you."
      );
    }
  }
  res.send("ok");
});

bot.launch();
app.listen(3000, () => console.log("Server running"));
