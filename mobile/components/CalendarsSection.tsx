// Réglages > Autres agendas (ELIO-26) : relier iCloud (mot de passe pour app) et Outlook (Microsoft),
// et choisir l'agenda principal, celui qui reçoit ce qu'Elio crée. Composant volontairement sobre :
// le design des Réglages est refait ailleurs (ELIO-20).

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api, ApiError } from "../lib/api";
import {
  accountOf,
  APP_PASSWORD_STEPS,
  CALENDAR_LABELS,
  CALENDAR_RETURN_URL,
  calendarOutcome,
  calendarOutcomeMessage,
  connectedCalendars,
  icloudIssue,
  isOutlookStartLink,
  normalizeAppPassword,
} from "../lib/calendars";
import { API_URL } from "../lib/env";
import type { CalendarProvider, CalendarsStatus } from "../lib/types";
import { type, useTheme } from "../theme";
import { Card } from "./ui";

type Busy = "icloud" | "outlook" | "primary" | null;

export function CalendarsSection() {
  const p = useTheme();
  const [status, setStatus] = useState<CalendarsStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [form, setForm] = useState<{ appleId: string; appPassword: string } | null>(null);

  const load = useCallback(() => {
    api
      .calendars()
      .then(setStatus)
      .catch(() => undefined); // serveur sans ELIO-26 : la section reste vide
  }, []);
  useFocusEffect(load);

  const run = async (what: Exclude<Busy, null>, title: string, job: () => Promise<CalendarsStatus | void>) => {
    setBusy(what);
    try {
      const next = await job();
      if (next) setStatus(next);
    } catch (err) {
      Alert.alert(title, err instanceof ApiError ? err.message : "Ça n'a pas marché. Réessaie.");
    } finally {
      setBusy(null);
    }
  };

  const linkIcloud = () => {
    if (!form) return;
    const issue = icloudIssue(form.appleId, form.appPassword);
    if (issue) return Alert.alert("iCloud", issue);
    return run("icloud", "iCloud", async () => {
      const next = await api.linkIcloud(form.appleId.trim(), normalizeAppPassword(form.appPassword));
      setForm(null);
      return next;
    });
  };

  const linkOutlook = () =>
    run("outlook", "Outlook", async () => {
      const { url } = await api.outlookLink();
      if (!isOutlookStartLink(url, API_URL)) throw new Error("lien inattendu");
      const message = calendarOutcomeMessage(calendarOutcome(await WebBrowser.openAuthSessionAsync(url, CALENDAR_RETURN_URL)));
      if (message) Alert.alert("Outlook", message);
      return api.calendars();
    });

  const unlink = (provider: "icloud" | "outlook") =>
    Alert.alert(`Délier ${CALENDAR_LABELS[provider]} ?`, "Elio ne lira plus cet agenda et n'y ajoutera plus rien.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Délier",
        style: "destructive",
        onPress: () => run(provider, CALENDAR_LABELS[provider], () => (provider === "icloud" ? api.unlinkIcloud() : api.unlinkOutlook())),
      },
    ]);

  const choosePrimary = (provider: CalendarProvider) => run("primary", "Agenda principal", () => api.setPrimaryCalendar(provider));

  if (!status) return null;
  const connected = connectedCalendars(status);

  const row = (provider: "icloud" | "outlook", onLink: () => void) => {
    const account = accountOf(status, provider);
    const linked = account !== undefined;
    if (!linked && !status.available[provider]) return null;
    return (
      <Pressable
        onPress={linked ? () => unlink(provider) : onLink}
        disabled={busy !== null}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityLabel={linked ? `Délier ${CALENDAR_LABELS[provider]}` : `Relier ${CALENDAR_LABELS[provider]}`}
      >
        <Ionicons name={provider === "icloud" ? "cloud-outline" : "mail-outline"} size={18} color={p.school} />
        <View style={{ flex: 1 }}>
          <Text style={[type.body, { color: p.ink }]}>{CALENDAR_LABELS[provider]}</Text>
          {linked && account ? (
            <Text style={[type.footnote, { color: p.ink2 }]} numberOfLines={1}>
              {account}
            </Text>
          ) : null}
        </View>
        {busy === provider ? (
          <ActivityIndicator size="small" color={p.ink3} />
        ) : (
          <Text style={[type.callout, { color: linked ? p.ink3 : p.school }]}>{linked ? "Délier" : "Relier"}</Text>
        )}
      </Pressable>
    );
  };

  return (
    <Card style={styles.card}>
      {row("icloud", () => setForm({ appleId: "", appPassword: "" }))}
      {form ? (
        <View style={styles.form}>
          <TextInput
            value={form.appleId}
            onChangeText={(appleId) => setForm({ ...form, appleId })}
            placeholder="Identifiant Apple (e-mail)"
            placeholderTextColor={p.ink3}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            style={[styles.input, { borderColor: p.line, color: p.ink }]}
          />
          <TextInput
            value={form.appPassword}
            onChangeText={(appPassword) => setForm({ ...form, appPassword })}
            placeholder="Mot de passe pour app (xxxx-xxxx-xxxx-xxxx)"
            placeholderTextColor={p.ink3}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textContentType="password"
            style={[styles.input, { borderColor: p.line, color: p.ink }]}
          />
          {APP_PASSWORD_STEPS.map((step, i) => (
            <Text key={step} style={[type.footnote, { color: p.ink2 }]}>
              {i + 1}. {step}
            </Text>
          ))}
          <View style={styles.actions}>
            <Pressable onPress={() => setForm(null)} style={styles.action} accessibilityRole="button">
              <Text style={[type.callout, { color: p.ink2 }]}>Annuler</Text>
            </Pressable>
            <Pressable onPress={linkIcloud} disabled={busy === "icloud"} style={styles.action} accessibilityRole="button">
              <Text style={[type.callout, { color: p.school, fontWeight: "600" }]}>Relier iCloud</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {row("outlook", linkOutlook)}

      {connected.length > 1 ? (
        <View style={styles.primary}>
          <Text style={[type.footnote, { color: p.ink2 }]}>Elio ajoute ses rendez-vous et tâches dans :</Text>
          <View style={styles.choices}>
            {connected.map((c) => {
              const on = status.primary === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => !on && choosePrimary(c)}
                  disabled={busy !== null}
                  style={[styles.choice, { borderColor: on ? p.school : p.line }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[type.callout, { color: on ? p.school : p.ink2 }]}>{CALENDAR_LABELS[c]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[type.footnote, { color: p.ink3 }]}>Les autres agendas sont lus pour éviter les conflits.</Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 6, paddingHorizontal: 14, marginBottom: 24 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  form: { gap: 8, paddingBottom: 8 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, fontSize: 16 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  action: { paddingHorizontal: 10, minHeight: 40, justifyContent: "center" },
  primary: { gap: 8, paddingVertical: 10 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
