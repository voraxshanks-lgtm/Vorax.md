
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

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    browser: ["VORAX BOT", "Chrome", "1.0.0"]
  });

  sessions.set(sessionId, {
    sock,
    phone,
    status: "connecting"
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const session = sessions.get(sessionId);
    if (!session) return;

    if (update.connection === "open") {
      session.status = "connected";
      console.log(`VORAX: session ${sessionId} connectée.`);
    }

    if (update.connection === "close") {
      const code = update.lastDisconnect?.error
        ?.output?.statusCode;

      if (code === DisconnectReason.loggedOut) {
        sessions.delete(sessionId);
        console.log("Session déconnectée définitivement.");
      } else {
        session.status = "disconnected";
      }
    }
  });

  try {
    await new Promise(resolve => setTimeout(resolve, 1500));

    if (state.creds.registered) {
      throw new Error("Ce compte possède déjà une session.");
    }

    const pairingCode = await sock.requestPairingCode(phone);

    return {
      sessionId,
      pairingCode,
      status: "waiting_for_pairing"
    };
  } catch (error) {
    sessions.delete(sessionId);
    sock.end(undefined);
    throw error;
  }
}

export function getSession(sessionId) {
  return sessions.get(sessionId) || null;
}
