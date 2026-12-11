export async function sendWelcome(sock, groupJid, participant) {
  const message = `
👑 BIENVENUE DANS THE SUPREMARCY VORAX EMPIRE !

Nous sommes ravis de t'accueillir.

Respect, discipline, loyauté et excellence.

🦅 THE SUPREMARCY VORAX EMPIRE
`;

  return sock.sendMessage(groupJid, {
    text: message,
    mentions: [participant]
  });
}

