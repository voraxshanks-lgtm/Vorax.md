
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { randomUUID, timingSafeEqual } from "crypto";

import {
  startPairing,
  getSession
} from "./core/pairing.js";

const app = express();

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.API_KEY;

if (!API_KEY || API_KEY.length < 32) {
  throw new Error("API_KEY manquante ou trop courte.");
}

app.disable("x-powered-by");

app.use(helmet());

app.use(express.json({
  limit: "10kb"
}));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

// Identifiant de requête
app.use((req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader("X-Request-ID", req.requestId);
  next();
});

// Authentification API
function authenticate(req, res, next) {
  const provided = req.headers["x-api-key"];

  if (typeof provided !== "string") {
    return res.status(401).json({
      error: "Authentification requise."
    });
  }

  const expectedBuffer = Buffer.from(API_KEY);
  const providedBuffer = Buffer.from(provided);

  if (
    expectedBuffer.length !== providedBuffer.length ||
    !timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    return res.status(401).json({
      error: "Clé API invalide."
    });
  }

  next();
}

// Page d'accueil
app.get("/", (req, res) => {
  res.json({
    name: "VORAX BOT",
    status: "online",
    version: "2.0.0"
  });
});

// Santé du serveur
app.get("/health", (req, res) => {
  res.json({
    status: "healthy",
    timestamp: new Date().toISOString()
  });
});

// Demande de jumelage
app.post("/api/pair", authenticate, async (req, res) => {
  try {
    const { phoneNumber } = req.body || {};

    if (
      typeof phoneNumber !== "string" ||
      !/^\+?[1-9]\d{7,14}$/.test(phoneNumber)
    ) {
      return res.status(400).json({
        error: "Numéro de téléphone invalide."
      });
    }

    const result = await startPairing(phoneNumber);

    return res.status(200).json({
      success: true,
      message: "Code de jumelage généré.",
      ...result
    });

  } catch (error) {
    console.error("PAIR ERROR:", error.message);

    return res.status(400).json({
      success: false,
      error: "Impossible de générer le code de jumelage."
    });
  }
});

// Vérification d'une session
app.get("/api/session/:id", authenticate, (req, res) => {
  const session = getSession(req.params.id);

  if (!session) {
    return res.status(404).json({
      error: "Session introuvable."
    });
  }

  res.json({
    success: true,
    status: session.status
  });
});

// Route inexistante
app.use((req, res) => {
  res.status(404).json({
    error: "Route introuvable."
  });
});

// Gestion globale des erreurs
app.use((err, req, res, next) => {
  console.error("SERVER ERROR:", err.message);

  if (res.headersSent) return next(err);

  res.status(500).json({
    error: "Erreur interne du serveur."
  });
});

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log("================================");
  console.log("       VORAX BOT ONLINE");
  console.log(`       PORT: ${PORT}`);
  console.log("       SECURITY: ACTIVE");
  console.log("================================");
});

// Arrêt propre
async function shutdown() {
  console.log("Arrêt de VORAX BOT...");

  server.close(() => {
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
    
