
export async function addToVoraxGroup(sock, groupJid, participant) {
  try {
    const metadata = await sock.groupMetadata(groupJid);

    if (!metadata) {
      return { success: false, message: "Groupe introuvable." };
    }

    const result = await sock.groupParticipantsUpdate(
      groupJid,
      [participant],
      "add"
    );

    return { success: true, result };
  } catch (error) {
    return {
      success: false,
      message: error.message
    };
  }
}
