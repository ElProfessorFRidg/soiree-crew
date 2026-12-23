import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { bearer, HttpError, offersApple, refusalCode, sendError, userFromToken, type Context } from "./context";
import { hashToken } from "./crypto";
import { LIVE_SESSION_REVOKED, LIVE_UNAUTHENTICATED } from "./live";
import { accountRoutes } from "./routes/accounts";
import { crewRoutes } from "./routes/crews";
import { moneyRoutes } from "./routes/money";
import { mutationRoutes } from "./routes/mutations";
import { partyRoutes } from "./routes/parties";
import { partyGuestRoutes } from "./routes/partyGuests";
import { photoRoutes } from "./routes/photos";
import { pollRoutes } from "./routes/polls";
import { cardRoutes } from "./routes/cards";
import { chatRoutes } from "./routes/chat";
import { cheersRoutes } from "./routes/cheers";
import { whereaboutsRoutes } from "./routes/whereabouts";
import { claimRoutes } from "./routes/claims";
import { downloadRoutes } from "./routes/downloads";
import { feedRoutes } from "./routes/feed";
import { gameRoutes } from "./routes/games";
import { aiOrderRoutes } from "./routes/aiOrder";
import { communityRoutes } from "./routes/community";
import { moderationRoutes } from "./routes/moderation";
import { referralRoutes } from "./routes/referrals";
import { gameWinRoutes } from "./routes/gameWins";
import { gribouilleRoutes } from "./routes/gribouille";
import { missionRoutes } from "./routes/missions";
import { betRoutes } from "./routes/bets";
import { stopRoutes } from "./routes/stops";
import { workplaceRoutes } from "./routes/workplace";
import { statsRoutes } from "./routes/stats";
import { profileRoutes } from "./routes/profiles";
import { radarRoutes } from "./routes/radar";
import { calendarRoutes } from "./routes/calendar";
import { recapRoutes } from "./routes/recap";
import { leaderboardRoutes } from "./routes/leaderboards";
import { syncRoutes } from "./routes/sync";
import { venueRoutes } from "./routes/venues";
import { venueFactRoutes } from "./routes/venueFacts";
import { notificationRoutes } from "./notifications/routes";
import { networkKey, RateLimitError, TokenBucket } from "./ratelimit";
import { API_VERSION, ApiCompatibility, compatibilityFailure } from "./apiCompatibility";
import { diagnosticRoutes, type RegisteredApi } from "./diagnostics";

const PUBLIC_ROUTES = new Set(["POST /v1/accounts", "POST /v1/accounts/apple", "POST /v1/sessions/apple", "POST /v1/sessions/claim", "POST /v1/sessions/password", "GET /v1/usernames/:name/available", "GET /v1/health", "GET /v1/ready", "GET /v1/info", "GET /download/android.json", "GET /download/soiree-crew.apk", "GET /v1/invites/:code", "GET /v1/crews/open", "GET /v1/live", "GET /i/:code", "GET /f/:code","GET /v1/photos/:id", "GET /v1/receipts/:id","GET /v1/calendar/:token.ics"]);

export async function buildApp(ctx: Context, options: { logger?: boolean; trustProxy?: boolean | number } = {}): Promise<FastifyInstance> {
  const compatibility = new ApiCompatibility(ctx.apiCompatibility, ctx.webAppUrl);
  // A generous network ceiling accommodates a whole bar behind one Wi-Fi relay. Once verified,
  // each account has its own read/write budgets; rotating a token does not reset those budgets.
  const networks = new TokenBucket(2400, 12_000, ctx.now);
  const guests = new TokenBucket(180, 600, ctx.now);
  const invalidTokens = new TokenBucket(60, 120, ctx.now);
  const media = new TokenBucket(600, 1800, ctx.now);
  const reads = new TokenBucket(180, 600, ctx.now);
  const writes = new TokenBucket(120, 240, ctx.now);
  const safety = new TokenBucket(20, 20, ctx.now);
  const app = Fastify({
    genReqId: () => `sc_${randomUUID()}`,
    // Behind Coolify's proxy every request comes from the proxy: without this, rate limits would
    // count all users as one address. Only set it when the port is reachable through the proxy alone.
    // (Cast: a boolean | number union confuses Fastify's server-type overloads.)
    trustProxy: (options.trustProxy ?? false) as boolean,
    // SEC-01: the live channel carries the token in its query string; logs keep the path only.
    logger: options.logger
      ? { serializers: { req: (req) => ({ method: req.method, url: req.url.split("?")[0] ?? "", remoteAddress: req.ip }) } }
      : false,
    bodyLimit: 512 * 1024,
    forceCloseConnections: true,
  });
  // Tokens travel in the Authorization header, never in cookies, so any origin may call the API.
  await app.register(cors, { origin: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE"], allowedHeaders: ["authorization", "content-type"], exposedHeaders: ["retry-after", "x-crew-request-id", "x-crew-diagnostic-code"] });
  await app.register(websocket);

  const registered = new Map<string, RegisteredApi>();
  app.addHook("onRoute", (route) => {
    if (!route.url.startsWith("/v1/")) return;
    for (const method of Array.isArray(route.method) ? route.method : [route.method]) {
      if (method !== "HEAD" && method !== "OPTIONS") registered.set(`${method} ${route.url}`, { method, path: route.url });
    }
  });

  app.addHook("onRequest", async (request) => {
    if (request.method !== "OPTIONS") networks.check(networkKey(request.ip));
  });

  // Authenticate and budget requests before parsing potentially large uploads.
  app.addHook("onRequest", async (request) => {
    if (request.method === "OPTIONS") return;
    const route = `${request.method} ${request.routeOptions.url ?? ""}`;
    const user = await userFromToken(ctx, bearer(request));
    const readCost = route === "GET /v1/places" ? 10 : route === "GET /v1/places/:id" ? 3 : 1;
    if (user) {
      request.user = user;
      const urgent = route === "POST /v1/sos" || route === "POST /v1/sos/:id/resolve" || route === "POST /v1/parties/:id/status";
      (urgent ? safety : request.method === "GET" || request.method === "HEAD" ? reads : writes).check(user.id, request.method === "GET" ? readCost : 1);
    } else {
      // Invalid credentials never select an account quota or silently become a guest.
      if (request.headers.authorization) {
        invalidTokens.check(networkKey(request.ip));
        throw new HttpError(401, await refusalCode(ctx, bearer(request)));
      }
      // Image tags use signed capability URLs rather than Authorization. A gallery behind a
      // shared Wi-Fi needs its own larger budget; each media handler still validates its signature.
      const signedMedia = route === "GET /v1/photos/:id" || route === "GET /v1/receipts/:id";
      (signedMedia ? media : guests).check(networkKey(request.ip), readCost);
      const publicPlace = route === "GET /v1/places" || route === "GET /v1/places/:id";
      if (!PUBLIC_ROUTES.has(route) && !(publicPlace && ctx.serverInfo?.public)) throw new HttpError(401, "unauthenticated");
    }
  });

  // SEC-03: once served over HTTPS, browsers must stay on it; nothing is framed or sniffed.
  // Authentication and quotas run first. A version header never grants access to a private route.
  app.addHook("onRequest", async (request) => {
    if (request.method !== "OPTIONS") compatibility.check(request.method, request.routeOptions.url ?? "", request.url.split("?")[0] ?? "", request.headers.accept);
  });

  const https = ctx.publicUrl.startsWith("https://");
  app.addHook("onSend", async (request, reply) => {
    reply.header("x-crew-request-id", request.id);
    if (reply.statusCode >= 400 && !reply.hasHeader("x-crew-diagnostic-code")) reply.header("x-crew-diagnostic-code", `SC_HTTP_${reply.statusCode}`);
    // Authenticated representations contain personal flags and must not enter shared HTTP caches.
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    if (https) reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    reply.header("x-frame-options", "DENY");
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof RateLimitError) reply.header("retry-after", String(error.retryAfterSeconds));
    if (error instanceof HttpError && error.details?.compatibility.reason === "feature_unavailable") reply.header("retry-after", "30");
    if (error instanceof ZodError) return reply.status(400).send({ error: "invalid" });
    return sendError(reply, error);
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/v1/")) return sendError(reply, compatibilityFailure("server_outdated"));
    return reply.status(404).send({ error: "not_found" });
  });

  app.get("/v1/health", async () => ({ ok: true }));
  diagnosticRoutes(app, ctx, registered, (method, path) => PUBLIC_ROUTES.has(`${method} ${path}`) || (!!ctx.serverInfo?.public && method === "GET" && ["/v1/places", "/v1/places/:id"].includes(path)));
  /** What the connect screen shows before signing up: a public server says so, with its name. */
  app.get("/v1/info", async () => ({
    name: ctx.serverInfo?.name || "Soirée Crew",
    description: ctx.serverInfo?.description ?? "",
    public: ctx.serverInfo?.public ?? false,
    api: { version: API_VERSION, compatibilityMessages: true },
    appleSignIn: offersApple(ctx),
    openCrews: ((await ctx.db.query<{ n: number }>("select count(*)::int as n from crews where open"))[0]?.n ?? 0),
  }));

  /** One socket per device. The token comes as a query parameter because browsers cannot set socket headers. */
  app.get("/v1/live", { websocket: true }, async (socket, request) => {
    const token = (request.query as { token?: string }).token;
    const user = await userFromToken(ctx, token);
    if (!user || !token) {
      const reason = await refusalCode(ctx, token);
      socket.close(reason === "session_revoked" ? LIVE_SESSION_REVOKED : LIVE_UNAUTHENTICATED, reason);
      return;
    }
    const remove = ctx.live.add(user.id, socket, hashToken(token));
    socket.on("close", remove);
    socket.send(JSON.stringify({ type: "hello" }));
  });

  accountRoutes(app, ctx);
  mutationRoutes(app, ctx);
  syncRoutes(app, ctx);
  crewRoutes(app, ctx);
  partyRoutes(app, ctx);
  partyGuestRoutes(app, ctx);
  pollRoutes(app, ctx);
  cardRoutes(app, ctx);
  feedRoutes(app, ctx);
  aiOrderRoutes(app, ctx);
  communityRoutes(app, ctx);
  moderationRoutes(app, ctx);
  referralRoutes(app, ctx);
  gameWinRoutes(app, ctx);
  gribouilleRoutes(app, ctx);
  missionRoutes(app, ctx);
  betRoutes(app, ctx);
  stopRoutes(app, ctx);
  workplaceRoutes(app, ctx);
  venueRoutes(app, ctx, ctx.hashSecret);
  venueFactRoutes(app, ctx);
  leaderboardRoutes(app, ctx);
  radarRoutes(app, ctx);
  calendarRoutes(app, ctx);
  moneyRoutes(app, ctx);
  recapRoutes(app, ctx);
  chatRoutes(app, ctx);
  claimRoutes(app, ctx);
  cheersRoutes(app, ctx);
  whereaboutsRoutes(app, ctx);
  downloadRoutes(app, ctx);
  profileRoutes(app, ctx);
  photoRoutes(app, ctx);
  statsRoutes(app, ctx);
  gameRoutes(app, ctx);
  notificationRoutes(app, ctx);
  return app;
}
