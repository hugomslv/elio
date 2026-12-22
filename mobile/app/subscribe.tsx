// Abonnement (planche Subscribe) : Elio Plus, mensuel ou annuel, ce qui est inclus, et un bouton vers le site.
// Le paiement se fait sur le site (Stripe) : aucun achat dans l'app. Les prix viennent du serveur (même source
// que la page /prix) ; un serveur trop ancien n'en donne pas, et l'écran les tait plutôt que d'en inventer.

import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ElioMascot } from "../components/ElioMascot";
import { Icon } from "../components/Icon";
import { Button, Card, IconButton, Title } from "../components/ui";
import { SITE_URL } from "../lib/env";
import { useProfile } from "../lib/profile";
import { hasStripeSubscription, monthsOffered, planLine, priceLine, subscriptionUrl, type PlanChoice } from "../lib/subscription";
import { font, glass, type, useTheme } from "../theme";

const FEATURES = [
  "Parle sans limite, à la voix ou par écrit",
  "Agenda recalé tout seul, cours inclus",
  "Mails triés et réponses prêtes",
  "Rappels d'anniversaires et idées cadeaux",
];

export default function SubscribeScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useProfile();
  const [plan, setPlan] = useState<PlanChoice>("monthly");
  const [busy, setBusy] = useState(false);
  const sub = profile?.subscription;
  const pricing = profile?.pricing;
  const manage = hasStripeSubscription(sub);
  const line = sub ? planLine(sub, Date.now()) : null;
  const price = pricing ? priceLine(pricing, plan) : null;
  const offered = pricing ? monthsOffered(pricing) : 0;

  const close = () => (router.canGoBack() ? router.back() : router.replace("/settings"));

  const open = async () => {
    setBusy(true);
    try {
      await WebBrowser.openBrowserAsync(subscriptionUrl(SITE_URL, sub), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
    } catch {
      Alert.alert("Abonnement", "La page n'a pas pu s'ouvrir. Vérifie ta connexion et réessaie.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}
    >
      <View style={styles.top}>
        <IconButton icon="x" label="Fermer" onPress={close} />
      </View>

      <View style={styles.hero}>
        <ElioMascot size={96} ring={false} />
        <Title size={30} style={styles.center}>
          Elio Plus
        </Title>
        <Text style={[type.callout, styles.center, { color: p.ink2 }]}>Ton assistant de vie, sans limite.</Text>
        {line ? (
          <Text style={[type.footnote, styles.center, { color: line.tone === "ok" ? p.accent : p.danger }]}>{line.text}</Text>
        ) : null}
      </View>

      {pricing && price ? (
        <>
          <View style={[styles.segments, glass(p)]} accessibilityRole="tablist">
            {(["monthly", "yearly"] as const).map((k) => {
              const on = plan === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setPlan(k)}
                  style={[styles.segment, on && { backgroundColor: "rgba(255, 255, 255, 0.14)" }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.segmentText, { color: on ? p.ink : p.ink2, fontFamily: on ? font.semibold : font.medium }]} numberOfLines={1}>
                    {k === "monthly" ? "Mensuel" : offered > 0 ? `Annuel · ${offered} mois offerts` : "Annuel"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.price} accessibilityLabel={`${price.amount} ${price.unit}`}>
            <View style={styles.priceRow}>
              <Text style={[styles.amount, { color: p.ink }]}>{price.amount}</Text>
              <Text style={[styles.unit, { color: p.ink2 }]}>{price.unit}</Text>
            </View>
            {price.note ? <Text style={[type.mono, { color: p.ink3, fontSize: 12 }]}>{price.note}</Text> : null}
          </View>
        </>
      ) : null}

      <Card style={styles.features}>
        {FEATURES.map((f) => (
          <View key={f} style={styles.feature}>
            <Icon name="check" size={18} color={p.accent} strokeWidth={2.4} />
            <Text style={[type.callout, { color: p.ink2, flex: 1 }]}>{f}</Text>
          </View>
        ))}
      </Card>

      <View style={styles.spacer} />

      <Button
        label={manage ? "Gérer mon abonnement" : "Choisir mon offre sur le site"}
        onPress={open}
        busy={busy}
        accessibilityLabel={manage ? "Gérer mon abonnement sur le site d'Elio" : "Choisir mon offre sur le site d'Elio"}
      />
      <Text style={[type.footnote, styles.center, styles.fine, { color: p.ink3 }]}>
        {manage
          ? "Changer d'offre, de carte ou résilier : tout se fait sur ton compte Elio."
          : `Paiement sécurisé sur le site d'Elio${pricing ? `, après ${pricing.trialDays} jours d'essai` : ""} · annulable à tout moment`}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 22, gap: 14 },
  top: { flexDirection: "row", justifyContent: "flex-end" },
  hero: { alignItems: "center", gap: 10, paddingTop: 4, paddingBottom: 6 },
  center: { textAlign: "center" },
  segments: { flexDirection: "row", height: 44, padding: 4, borderRadius: 22 },
  segment: { flex: 1, borderRadius: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentText: { fontSize: 14 },
  price: { alignItems: "center", gap: 8 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  amount: { fontFamily: font.display, fontSize: 44, lineHeight: 52 },
  unit: { fontFamily: font.medium, fontSize: 16 },
  features: { gap: 12, paddingVertical: 16, paddingHorizontal: 18 },
  feature: { flexDirection: "row", alignItems: "center", gap: 12 },
  spacer: { flex: 1, minHeight: 12 },
  fine: { marginTop: -2 },
});
