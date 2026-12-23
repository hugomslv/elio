// Messages WhatsApp à envoyer (ELIO-62) : ce qu'Elio a préparé, pour quand, à qui. Elio n'envoie rien lui-même :
// à l'heure dite, la notif ouvre WhatsApp avec le texte prêt.

import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RowAction, SettingRow } from "../components/SettingRow";
import { Button, Card, Divider, EmptyState, ErrorBanner, Header, IconButton } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { openWhatsapp, pickPhone, readPhones } from "../lib/messages";
import { phoneName, type Phones } from "../lib/messageLogic";
import { useProfile } from "../lib/profile";
import { useSession } from "../lib/session";
import { useToday } from "../lib/today";
import type { PlannedMessage } from "../lib/types";
import { type, useTheme } from "../theme";

export default function MessagesScreen() {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const userId = useSession().session?.user.id ?? "";
  const tz = useProfile().profile?.timezone ?? null;
  const { refresh: refreshToday } = useToday();
  const [items, setItems] = useState<PlannedMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phones, setPhones] = useState<Phones>({});

  const load = useCallback(async () => {
    try {
      const [next, saved] = await Promise.all([api.plannedMessages(), readPhones(userId)]);
      setItems(next);
      setPhones(saved);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Tes messages n'ont pas pu être chargés.");
    }
  }, [userId]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const choose = async (m: PlannedMessage) => {
    try {
      const next = await pickPhone(userId, m.to, tz);
      if (next) setPhones(next);
    } catch {
      Alert.alert("Contacts", "Tes contacts n'ont pas pu s'ouvrir.");
    }
  };

  const remove = (m: PlannedMessage) =>
    Alert.alert(`Arrêter le message à ${m.to} ?`, "Elio ne te le rappellera plus.", [
      { text: "Annuler", style: "cancel" },
      {
        text: "Arrêter",
        style: "destructive",
        onPress: async () => {
          try {
            await api.deletePlannedMessage(m.id);
            setItems((list) => list?.filter((x) => x.id !== m.id) ?? null);
            // La journée rechargée recalcule les notifs : celles de ce message disparaissent.
            void refreshToday();
          } catch (err) {
            Alert.alert("Messages", err instanceof ApiError ? err.message : "Le message n'a pas pu être arrêté.");
          }
        },
      },
    ]);

  return (
    <ScrollView
      style={{ backgroundColor: p.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}
    >
      <Header
        left={<IconButton icon="back" label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
        title="Messages à envoyer"
        subtitle="À l'heure dite, touche la notif : WhatsApp s'ouvre avec le texte prêt, et tu appuies sur Envoyer."
        size={24}
      />
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {!items && !error ? <ActivityIndicator color={p.ink3} /> : null}
      {items && !items.length ? (
        <EmptyState
          icon="send"
          title="Aucun message prévu"
          body={"Dis à Elio : «\u00a0Tous les mercredis à 18 h, demande à Mathias s'il vient vendredi, avec un ton différent à chaque fois.\u00a0»"}
        />
      ) : null}
      {items?.map((m) => {
        const next = m.upcoming[0];
        const known = !!phones[phoneName(m.to)];
        return (
          <Card key={m.id} style={styles.card}>
            <View style={styles.head}>
              <View style={styles.headText}>
                <Text style={[type.headline, { color: p.ink }]}>{m.to}</Text>
                <Text style={[type.footnote, { color: p.accent }]}>{m.when}</Text>
              </View>
              <IconButton icon="trash" label={`Arrêter le message à ${m.to}`} color={p.ink2} size={38} onPress={() => remove(m)} />
            </View>
            {next ? (
              <Text style={[type.callout, { color: p.ink2 }]} selectable>
                {next.text}
              </Text>
            ) : null}
            <Divider />
            <SettingRow
              icon="user"
              label="Contact"
              sub={known ? "Numéro gardé sur ce téléphone" : "Sans lui, WhatsApp te demande à qui envoyer"}
              right={<RowAction label={known ? "Changer" : "Choisir"} />}
              onPress={() => choose(m)}
              accessibilityLabel={`${known ? "Changer" : "Choisir"} le contact pour ${m.to}`}
            />
            {next ? <Button label="Ouvrir WhatsApp" icon="send" kind="glass" small onPress={() => void openWhatsapp(userId, m.to, next.text)} /> : null}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
  card: { gap: 12, marginBottom: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  headText: { flex: 1, gap: 2 },
});
