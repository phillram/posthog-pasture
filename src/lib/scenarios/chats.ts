import { pick, randInt } from "../random";
import { SHOP_PRODUCTS } from "../shopCatalog";

export interface ChatTurn {
  ask: string;
  tool: string;
  result: string;
  reply: string;
}

const product = () => pick(SHOP_PRODUCTS);
const day = () => pick(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]);
const orderId = () => randInt(1000, 9999);

/** Conversations with the shop assistant. A chat stays on one subject, one turn after another. */
const CONVERSATIONS: (() => ChatTurn[])[] = [
  () => {
    const [id, shipped] = [orderId(), day()];
    return [
      { ask: `Where is order ${id}?`, tool: "look_up_order", result: `Order ${id} shipped on ${shipped}.`, reply: `Order ${id} shipped on ${shipped} and should arrive in two days.` },
      { ask: "Can I change the delivery address?", tool: "look_up_order", result: `Order ${id} is with the carrier.`, reply: "It's already with the carrier, so I can't change it. You can redirect it from the tracking page." },
      { ask: "What happens if nobody is home?", tool: "search_policies", result: "Carrier tries twice, then holds for 7 days.", reply: "The carrier tries twice, then keeps it at a pickup point for a week." },
    ];
  },
  () => {
    const height = randInt(155, 200);
    const size = height < 168 ? "small" : height < 178 ? "medium" : height < 187 ? "large" : "extra large";
    return [
      { ask: `Which hoodie size fits someone ${height} cm tall?`, tool: "search_size_guide", result: `${size}: fits ${height} cm.`, reply: `A ${size} should fit well.` },
      { ask: "Does it shrink in the wash?", tool: "search_products", result: "Hoodie: pre-shrunk cotton, wash at 30.", reply: "Very little. The cotton is pre-shrunk, but wash it at 30 degrees." },
    ];
  },
  () => {
    const item = product();
    return [
      { ask: `Can I return a ${item.name} I already opened?`, tool: "search_policies", result: "Returns accepted within 30 days.", reply: "Yes, within 30 days of delivery." },
      { ask: "Who pays for the return?", tool: "search_policies", result: "Free returns above $25.", reply: item.price > 25 ? "We do, because it cost more than $25." : "Returns are free above $25, so this one costs you the postage." },
      { ask: "How long does the refund take?", tool: "search_policies", result: "Refunds take 5 to 7 working days.", reply: "Five to seven working days after we get it back." },
    ];
  },
  () => {
    const [budget, item] = [pick([15, 20, 30, 50]), product()];
    return [
      { ask: `Suggest a gift under $${budget} for ${pick(["my sister", "a coworker", "someone who has everything", "a ten year old"])}.`, tool: "search_products", result: `${item.name}, $${item.price}.`, reply: item.price < budget ? `The ${item.name} is $${item.price} and very popular.` : `The ${item.name} is $${item.price}, a little over your budget. Would stickers do?` },
      { ask: "Can you gift wrap it?", tool: "search_policies", result: "No gift wrapping.", reply: "Not yet, sorry. It does come in a plain box without a price." },
    ];
  },
  () => {
    const item = product();
    return [
      { ask: `Is the ${item.name} back in stock?`, tool: "list_stock", result: `${item.name}: ${randInt(0, 60)} left.`, reply: `Yes, but there aren't many left. Order today to be sure of one.` },
      { ask: "Can you hold one for me?", tool: "search_policies", result: "No reservations.", reply: "I can't hold items, but your cart keeps it for an hour." },
    ];
  },
  () => [
    { ask: "My gift card doesn't work.", tool: "look_up_gift_card", result: `Balance: $${randInt(10, 75)}.`, reply: "The card is fine and still has money on it. The Apply button has a known problem, so I've told the team." },
    { ask: "So how do I pay with it now?", tool: "search_policies", result: "Agents can apply gift cards by hand.", reply: "Place the order as usual, then ask support to move the cost to your gift card." },
  ],
  () => [
    { ask: `Do you ship to ${pick(["Norway", "Brazil", "New Zealand", "South Korea"])}?`, tool: "search_policies", result: "Ships to 40 countries.", reply: `Yes. It takes ${randInt(6, 14)} days and costs $${randInt(9, 24)}.` },
    { ask: "Will I pay customs?", tool: "search_policies", result: "Duties are paid by the customer.", reply: "Possibly. Your country's customs office decides, and we don't collect it for them." },
  ],
  () => [
    { ask: "Is there a discount for a team order?", tool: "search_policies", result: "10% off 20 items or more.", reply: "Yes, 10% off when you order 20 items or more." },
    { ask: `We need ${randInt(22, 120)} hoodies with our logo.`, tool: "create_quote", result: "Quote created.", reply: "I've made a quote and sent it to your email. Printing adds about a week." },
  ],
  () => [
    { ask: `I was charged twice for order ${orderId()}.`, tool: "look_up_payment", result: "One charge, one expired authorization.", reply: "Only one payment went through. The other is a hold that your bank releases in a few days." },
    { ask: "Are you sure? Both show as paid.", tool: "look_up_payment", result: "Authorization voided.", reply: "Yes, we cancelled the second one. If it's still there in five days, send us a screenshot." },
  ],
  () => [
    { ask: "What are your plushies made of?", tool: "search_products", result: "Recycled polyester, embroidered eyes.", reply: "Recycled polyester, and the eyes are embroidered, so there are no loose parts." },
    { ask: "Safe for a baby?", tool: "search_policies", result: "Plushies: age 0 and up.", reply: "Yes, from birth." },
  ],
  () => [
    { ask: `Write me a poem about ${pick(["hedgehogs", "mugs", "Mondays"])}.`, tool: "search_products", result: "No match.", reply: "I'm better at orders than poems. Can I help you find something in the shop?" },
  ],
  () => [
    { ask: `Cancel order ${orderId()} please.`, tool: "cancel_order", result: "Cancelled before packing.", reply: "Done. You'll get your money back in five to seven working days." },
    { ask: "Actually, can you undo that?", tool: "cancel_order", result: "Cancelled orders cannot be restored.", reply: "I can't restore it, sorry. You can order again from your order history with one click." },
  ],
];

export function newChat(): ChatTurn[] {
  return pick(CONVERSATIONS)();
}
