import { chance, pick, pickWeighted, randInt, uuidv7 } from "../random";
import { SHOP_PRODUCTS } from "../shopCatalog";
import { newChat } from "./chats";
import { Session } from "./session";
import { momentIn, recentIncident, releaseAt } from "./story";
import type { Scenario } from "./types";

const MODELS = [
  ["anthropic", "claude-sonnet-5-6", 5],
  ["anthropic", "claude-opus-5-6", 1],
  ["anthropic", "claude-haiku-5-5", 4],
  ["openai", "gpt-5-mini", 3],
  ["google", "gemini-2.5-flash", 2],
] as const;

export const aiObservability: Scenario = {
  id: "ai",
  label: "AI observability",
  emoji: "🤖",
  description: "A shop assistant answers questions with several models, looks things up with tools, and sometimes fails.",
  sends: [
    "Traces with nested spans, tool calls, embeddings and generations",
    "Tokens, latency and models, which PostHog turns into costs",
    "Model errors, user ratings, written feedback and evaluation results",
  ],
  destinations: [{ label: "AI observability", path: "/ai-observability" }],
  options: [
    { id: "turns", type: "number", label: "Messages per chat", help: "Each message is one trace. A chat is one AI session.", min: 1, max: 6, presets: [1, 2, 4], default: 2 },
    { id: "errorPct", type: "number", label: "Failed generations", help: "Rate limits and timeouts from the model provider.", min: 0, max: 100, unit: "%", presets: [0, 6, 30], default: 6 },
  ],
  defaultUsers: 25,
  maxUsers: 200,
  daily: { users: 30 },
  returning: { from: "regulars", pct: 80 },
  build(ctx) {
    const incident = recentIncident(ctx.now, ctx.timingMode);
    const outage = incident?.kind === "ai_provider" ? incident : null;
    const events = ctx.users.flatMap((user, index) => {
      // During an outage at the model provider, a third of the day's chats fail.
      const caughtInOutage = outage !== null && chance(35);
      const session = new Session(ctx, user, { index, common: { $lib: "posthog-node" }, endAt: caughtInOutage ? momentIn(outage) : undefined });
      let chat = newChat();
      let turnInChat = 0;
      const aiSessionId = uuidv7(ctx.now);

      for (let turn = 0; turn < Number(ctx.options.turns); turn++) {
        if (turnInChat === chat.length) [chat, turnInChat] = [newChat(), 0];
        const { ask, tool, result, reply } = chat[turnInChat];
        const history = chat.slice(0, turnInChat).flatMap((t) => [{ role: "user", content: t.ask }, { role: "assistant", content: t.reply }]);
        turnInChat++;
        const [provider, model] = pickWeighted(MODELS.map((m) => [m, m[2]] as const));
        const traceId = uuidv7(ctx.now);
        const rootId = crypto.randomUUID();
        const generationId = crypto.randomUUID();
        const ids = { $ai_trace_id: traceId, $ai_session_id: aiSessionId };
        const failed = caughtInOutage || chance(Number(ctx.options.errorPct));
        const latency = randInt(400, 6000) / 1000;
        const question = [{ role: "system", content: "You help customers of a hedgehog shop." }, ...history, { role: "user", content: ask }];

        session.add("$ai_embedding", {
          ...ids, $ai_parent_id: rootId, $ai_span_id: crypto.randomUUID(), $ai_span_name: "embed_question",
          $ai_provider: "openai", $ai_model: "text-embedding-3-small", $ai_input: ask, $ai_input_tokens: randInt(8, 30), $ai_latency: 0.08, $ai_http_status: 200,
        });
        session.add("$ai_span", {
          ...ids, $ai_parent_id: rootId, $ai_span_id: crypto.randomUUID(), $ai_span_name: tool,
          $ai_input_state: { query: ask }, $ai_output_state: { result: result }, $ai_latency: randInt(20, 400) / 1000, $ai_is_error: false,
        });
        session.add("$ai_generation", {
          ...ids, $ai_parent_id: rootId, $ai_span_id: generationId, $ai_generation_id: generationId, $ai_span_name: "answer_customer",
          $ai_provider: provider, $ai_model: model, $ai_stream: true, $ai_temperature: 0.4, $ai_latency: latency, $ai_time_to_first_token: latency / 4,
          $ai_input: question,
          $ai_tools: [{ type: "function", function: { name: tool, description: "Looks up shop information", parameters: { type: "object", properties: { query: { type: "string" } } } } }],
          $ai_input_tokens: randInt(300, 4000),
          ...(failed
            ? { $ai_is_error: true, $ai_error: pick(["Rate limit exceeded", "Request timed out"]), $ai_http_status: pick([429, 504]), $ai_output_tokens: 0 }
            : { $ai_is_error: false, $ai_http_status: 200, $ai_output_tokens: randInt(40, 700), $ai_output_choices: [{ role: "assistant", content: reply }] }),
        });
        session.add("$ai_trace", {
          ...ids, $ai_span_id: rootId, $ai_span_name: "shop_assistant", $ai_latency: latency + 0.4, $ai_is_error: failed,
          $ai_input_state: { message: ask }, $ai_output_state: failed ? null : { reply: reply },
        });

        if (failed) continue;
        if (chance(35)) session.add("$ai_metric", { $ai_trace_id: traceId, $ai_metric_name: "quality", $ai_metric_value: chance(80) ? "good" : "bad" });
        if (chance(12)) session.add("$ai_feedback", { $ai_trace_id: traceId, $ai_feedback_text: pick(["Exactly what I needed.", "It answered a different question.", "Quick and clear.", "Too long, I just wanted a yes or no.", "Better than waiting for an email.", "It gave me the old returns policy.", "Polite, but it didn't fix my problem."]) });
        if (chance(30)) {
          session.add("$ai_evaluation", {
            $ai_trace_id: traceId, $ai_target_event_id: generationId, $ai_target_event_type: "$ai_generation",
            $ai_evaluation_id: "00000000-0000-4000-8000-00000000da7a", $ai_evaluation_name: "Stays on topic",
            $ai_evaluation_result: chance(90), $ai_evaluation_result_type: "boolean", $ai_evaluation_applicable: true, $ai_evaluation_runtime: "llm_judge",
            $ai_evaluation_reasoning: "Compared the reply with the customer's question.",
          });
        }
      }
      return session.build();
    });
    return { events };
  },
};

const TOOLS = [
  { name: "search_products", category: "Catalog", description: "Search the hedgehog shop.", args: () => ({ query: pick(["mug", "hoodie", "gift under $20", "plushie"]) }), intent: "Finding a gift that fits the customer's budget." },
  { name: "get_product", category: "Catalog", description: "Read one product.", args: () => ({ product_id: pick(SHOP_PRODUCTS).id }), intent: "Comparing two products before recommending one." },
  { name: "get_order", category: "Orders", description: "Read one order.", args: () => ({ order_id: String(randInt(1000, 9999)) }), intent: "Checking when an order will arrive." },
  { name: "cancel_order", category: "Orders", description: "Cancel an order that hasn't shipped.", args: () => ({ order_id: String(randInt(1000, 9999)) }), intent: "Cancelling an order the customer placed twice." },
  { name: "create_refund", category: "Orders", description: "Refund an order.", args: () => ({ order_id: String(randInt(1000, 9999)), reason: pick(["damaged", "wrong_item", "late"]) }), intent: "Refunding an item that arrived damaged." },
  { name: "list_stock", category: "Inventory", description: "List stock by warehouse.", args: () => ({ warehouse: pick(["north", "south", "harbor"]) }), intent: "Checking whether hoodies need a reorder." },
  { name: "create_purchase_order", category: "Inventory", description: "Reorder stock from a supplier.", args: () => ({ product_id: pick(SHOP_PRODUCTS).id, quantity: pick([50, 100, 250]) }), intent: "Restocking mugs before the winter sale." },
  { name: "find_customer", category: "Customers", description: "Look up a customer.", args: () => ({ plan: pick(["free", "pro", "enterprise"]) }), intent: "Finding customers to invite to the beta." },
  { name: "sales_report", category: "Reports", description: "Summarize sales for a period.", args: () => ({ days: pick([7, 30, 90]) }), intent: "Writing the weekly sales update." },
] as const;

const CLIENTS = [
  { $mcp_client_name: "claude-code", $mcp_client_version: "2.1.0", $mcp_llm_model: "claude-opus-5-6" },
  { $mcp_client_name: "cursor-vscode", $mcp_client_version: "1.0.0", $mcp_llm_model: "gpt-5-mini" },
  { $mcp_client_name: "claude-ai", $mcp_client_version: "0.1.0", $mcp_llm_model: "claude-sonnet-5-6" },
];

const MCP_FAILURES = [
  { $mcp_error_type: "validation", $mcp_error_message: "order_id must be a number", $mcp_error_status: 400 },
  { $mcp_error_type: "permission", $mcp_error_message: "Missing scope orders:write", $mcp_error_status: 403 },
  { $mcp_error_type: "timeout", $mcp_error_message: "Warehouse did not answer in time", $mcp_error_status: 504 },
];

export const mcpAnalytics: Scenario = {
  id: "mcp",
  label: "MCP analytics",
  emoji: "🔌",
  description: "AI agents connect to the shop's MCP server, call its tools, and report what's missing.",
  sends: [
    "Connections and tool lists from three MCP clients",
    "Tool calls with intent, duration, arguments and errors",
    "Missing capability reports and agent feedback",
  ],
  destinations: [{ label: "MCP analytics", path: "/mcp-analytics" }],
  options: [
    { id: "calls", type: "number", label: "Tool calls per session", help: "The most calls one agent session makes.", min: 1, max: 30, presets: [3, 8, 20], default: 8 },
    { id: "errorPct", type: "number", label: "Failed calls", help: "Validation, permission and timeout errors.", min: 0, max: 100, unit: "%", presets: [0, 10, 40], default: 10 },
  ],
  defaultUsers: 25,
  maxUsers: 200,
  daily: { users: 25 },
  returning: { from: "regulars", pct: 60 },
  build(ctx) {
    const events = ctx.users.flatMap((user, index) => {
      const session = new Session(ctx, user, {
        index,
        common: {
          $lib: "posthog-node-mcp",
          $mcp_source: "posthog_mcp_analytics",
          $mcp_server_name: "hedgehog-shop",
          $mcp_server_version: `1.${releaseAt(ctx.now).number}.0`,
          $mcp_protocol_version: "2025-11-25",
          $mcp_session_id: crypto.randomUUID(),
          $mcp_conversation_id: uuidv7(ctx.now),
          $mcp_llm_model_source: "self_reported",
          ...pick(CLIENTS),
        },
      });
      session.add("$mcp_initialize");
      session.add("$mcp_tools_list", { $mcp_listed_tool_names: TOOLS.map((t) => t.name) });

      const main = pick(TOOLS);
      for (let i = 0; i < randInt(1, Number(ctx.options.calls)); i++) {
        const tool = chance(70) ? main : pick(TOOLS);
        const args = tool.args();
        const failure = chance(Number(ctx.options.errorPct)) ? pick(MCP_FAILURES) : null;
        session.add("$mcp_tool_call", {
          $mcp_tool_name: tool.name, $mcp_resource_name: tool.name, $mcp_tool_category: tool.category, $mcp_tool_description: tool.description,
          $mcp_parameters: args, $mcp_input_keys: Object.keys(args), $mcp_intent: main.intent, $mcp_intent_source: "context_parameter",
          $mcp_duration_ms: failure?.$mcp_error_type === "timeout" ? randInt(8000, 30000) : randInt(40, 1800),
          $mcp_is_error: failure !== null,
          $mcp_response: { content: [{ type: "text", text: failure ? failure.$mcp_error_message : `${tool.name} completed.` }], ...(failure ? { isError: true } : {}) },
          ...failure,
        });
      }
      if (chance(12)) {
        session.add("$mcp_missing_capability", { $mcp_resource_name: "get_more_tools", $mcp_intent: "Looking for a way to change a delivery address.", $mcp_intent_source: "context_parameter" });
      }
      if (chance(15)) {
        session.add("$mcp_feedback", pick([
          { $mcp_feedback_type: "missing_capability", $mcp_feedback_summary: "No tool to update several orders at once.", $mcp_feedback_sentiment: "neutral", $mcp_feedback_task_completed: true },
          { $mcp_feedback_type: "issue", $mcp_feedback_summary: "list_stock times out for the north warehouse.", $mcp_feedback_tool: "list_stock", $mcp_feedback_sentiment: "negative", $mcp_feedback_task_completed: false },
          { $mcp_feedback_type: "praise", $mcp_feedback_summary: "search_products returned the right item first time.", $mcp_feedback_tool: "search_products", $mcp_feedback_sentiment: "positive", $mcp_feedback_task_completed: true },
        ]));
      }
      return session.build();
    });
    return { events };
  },
};
