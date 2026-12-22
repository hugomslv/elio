// « Signaler cette réponse », sous chaque réponse d'Elio (Apple 1.2) : ouvre un mail déjà rempli, que la personne relit et
// envoie elle-même. Sans adresse connue ou sans app de mail, la page d'aide s'ouvre.

import { Linking, Pressable, StyleSheet, Text } from "react-native";
import { useProfile } from "../lib/profile";
import { reportMailUrl } from "../lib/reportLogic";
import { openHelp } from "../lib/sitePages";
import { type, useTheme } from "../theme";

export function ReportReply({ reply }: { reply: string }) {
  const p = useTheme();
  const { profile } = useProfile();
  const report = () => {
    const url = reportMailUrl(profile?.supportEmail, reply);
    if (!url) return openHelp();
    Linking.openURL(url).catch(openHelp);
  };
  return (
    <Pressable onPress={report} hitSlop={10} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Text style={[type.footnote, { color: p.ink3 }]}>Signaler cette réponse</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({ link: { alignSelf: "flex-start", marginTop: 6 } });
