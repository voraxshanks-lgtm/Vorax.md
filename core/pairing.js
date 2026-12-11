
import {
  default as makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} from "@whiskeysockets/baileys";

import pino from "pino";
import path from "path";
import { randomUUID } from "crypto";
import fs from "fs/promises";

const sessions = new Map();
const SESSION_DIR = path.resolve("sessions");

const PAIRING_DURATION = 5 * 60 * 1000;

export async function startPairing(phoneNumber) {
  const phone = String(phoneNumber).replace(/\D/g, "");

  if (!/^[1-9]\d{7,14}$/.test(phone)) {
    throw new Error("Numéro WhatsApp invalide.");
  }

  await fs.mkdir(SESSION_DIR, { recursive: true });

  const sessionId = randomUUID();
  const sessionPath = path.join(SESSION_DIR, sessionId);

  const { state, saveCreds } =
    await useMultiFileAuthState(sessionPath);

  if (state.creds.registered) {
    throw new Error("Cette session est déjà enregistrée.");
  }

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "warn" }),
    printQRInTerminal: false,
    browser: ["VORAX BOT", "Chrome", "1.0.0"],
    connectTimeoutMs: 30000,
    defaultQueryTimeoutMs: 60000,
    keepAliveIntervalMs: 25000,
    syncFullHistory: false
  });

  const session = {
    sock,
    phone,
    status: "connecting",
    pairingCode: null,
    expiresAt: null,
    createdAt: Date.now()
  };

  sessions.set(sessionId, session);

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    if (update.connection === "open") {
      session.status = "connected";
      session.pairingCode = null;

      clearTimeout(session.expirationTimer);

      console.log(`[VORAX] Session ${sessionId} connectée.`);
    }

    if (update.connection === "close") {
      const code = update.lastDisconnect?.error
        ?.output?.statusCode;

      session.status = "disconnected";
      session.pairingCode = null;

      clearTimeout(session.expirationTimer);

      console.error(
        `[VORAX] Connexion fermée : ${code || "inconnu"}`
      );

      if (code === DisconnectReason.loggedOut) {
        sessions.delete(sessionId);
      }
    }
  });

  try {
    // Attendre l'initialisation de la connexion.
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error("Délai de connexion dépassé."));
      }, 30000);

      const handler = (update) => {
        if (update.connection === "connecting") {
          cleanup();
          resolve();
        }

        if (update.connection === "close") {
          cleanup();
          reject(new Error("Connexion WhatsApp fermée."));
        }
      };

      function cleanup() {
        clearTimeout(timeout);
        sock.ev.off("connection.update", handler);
      }

      sock.ev.on("connection.update", handler);
    });

    if (session.status === "disconnected") {
      throw new Error("Connexion interrompue.");
    }

    const pairingCode = await sock.requestPairingCode(phone);

    session.pairingCode = pairingCode;
    session.status = "waiting_for_pairing";
    session.expiresAt = Date.now() + PAIRING_DURATION;

    // Expiration après 5 minutes si le compte n'est pas connecté.
    session.expirationTimer = setTimeout(async () => {
      if (session.status !== "connected") {
        session.status = "expired";
        session.pairingCode = null;

        sessions.delete(sessionId);

        try {
          sock.end(undefined);
        } catch {}

        await fs.rm(sessionPath, {
          recursive: true,
          force: true
        }).catch(() => {});

        console.log(`[VORAX] Code expiré : ${sessionId}`);
      }
    }, PAIRING_DURATION);

    return {
      success: true,
      sessionId,
      pairingCode,
      status: "waiting_for_pairing",
      expiresIn: 300,
      expiresAt: new Date(session.expiresAt).toISOString()
    };

  } catch (error) {
    sessions.delete(sessionId);

    try {
      sock.end(undefined);
    } catch {}

    await fs.rm(sessionPath, {
      recursive: true,
      force: true
    }).catch(() => {});

    console.error("[VORAX PAIRING ERROR]", error.message);

    throw error;
  }
}

export function getSession(sessionId) {
  const session = sessions.get(sessionId);

  if (!session) return null;

  return {
    status: session.status,
    expiresAt: session.expiresAt,
    remainingSeconds: session.expiresAt
      ? Math.max(0, Math.ceil(
          (session.expiresAt - Date.now()) / 1000
        ))
      : null
  };
    }
        
