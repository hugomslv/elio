// Import des Contacts de l'iPhone : iOS demande l'accès, puis la personne coche qui elle veut dans Elio.
// Seuls le nom et l'anniversaire sont lus. Partagé entre l'introduction, les Réglages et l'onglet Personnes.

import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, ApiError } from "../lib/api";
import { frenchShortDayMonth, matchesQuery } from "../lib/format";
import { useIphone } from "../lib/iphone";
import { askAccess, readContacts } from "../lib/iphoneDevice";
import { IMPORT_BATCH, importedLabel, MAX_IMPORT, newContacts, type DeviceContact } from "../lib/iphoneLogic";
import { askInSettings } from "../lib/iphoneSettings";
import { usePeople } from "../lib/people";
import { useToday } from "../lib/today";
import { font, glass, type, useTheme } from "../theme";
import { CheckCircle } from "./CheckCircle";
import { Icon } from "./Icon";
import { Button, Header, IconButton } from "./ui";

const errorText = (err: unknown) => (err instanceof ApiError ? err.message : "Ça n'a pas marché. Réessaie.");

/** `sheet` est à poser dans l'écran ; `start` demande l'accès puis ouvre la liste. */
export function useContactImport(onDone?: (added: number) => void) {
  const { prefs, saveImported } = useIphone();
  const { refresh: refreshPeople } = usePeople();
  const { refresh: refreshToday } = useToday();
  const [busy, setBusy] = useState(false);
  const [contacts, setContacts] = useState<DeviceContact[] | null>(null);

  const start = async () => {
    setBusy(true);
    try {
      if (!(await askAccess("contacts"))) return askInSettings("contacts");
      const [{ contacts: all, limited }, people] = await Promise.all([readContacts(), api.people()]);
      const fresh = newContacts(all, people);
      if (fresh.length) return setContacts(fresh);
      Alert.alert(
        all.length ? "Tout est déjà à jour" : "Aucun contact trouvé",
        limited ? "Elio ne voit que les contacts que tu as choisis. Tu peux élargir l'accès dans les Réglages de l'iPhone." : all.length ? "Tes contacts sont tous dans Elio." : "Ton carnet d'adresses est vide.",
      );
    } catch (err) {
      Alert.alert("Contacts", errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const add = async (chosen: DeviceContact[]) => {
    const done = { added: 0, completed: 0 };
    try {
      // Par petits groupes : un grand carnet dépasserait le temps d'une requête.
      for (let i = 0; i < chosen.length; i += IMPORT_BATCH) {
        const part = await api.importContacts(chosen.slice(i, i + IMPORT_BATCH));
        done.added += part.added;
        done.completed += part.completed;
      }
    } finally {
      // Même coupé au milieu, ce qui est déjà ajouté se voit tout de suite.
      if (done.added) await saveImported((prefs.birthdays ?? 0) + done.added);
      refreshPeople();
      refreshToday(); // replanifie les rappels d'anniversaire
    }
    setContacts(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (onDone) onDone(done.added + done.completed);
    else Alert.alert("Contacts", importedLabel(done));
  };

  const sheet = contacts ? <ContactSheet contacts={contacts} onAdd={add} onClose={() => setContacts(null)} /> : null;
  return { start, busy, sheet };
}

function ContactSheet({ contacts, onAdd, onClose }: { contacts: DeviceContact[]; onAdd: (chosen: DeviceContact[]) => Promise<void>; onClose: () => void }) {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  // Un anniversaire noté dans le carnet : sans doute un proche, coché d'avance.
  const [chosen, setChosen] = useState(() => new Set(contacts.filter((c) => c.birthday).slice(0, MAX_IMPORT).map((c) => c.name)));
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => contacts.filter((c) => matchesQuery({ name: c.name, grp: null, interests: [] }, query)), [contacts, query]);
  const all = shown.length > 0 && shown.every((c) => chosen.has(c.name));

  const toggle = (name: string) => {
    if (!chosen.has(name) && chosen.size >= MAX_IMPORT) return Alert.alert("C'est beaucoup de monde", `Tu peux ajouter ${MAX_IMPORT} personnes à la fois.`);
    Haptics.selectionAsync().catch(() => undefined);
    setChosen((s) => {
      const next = new Set(s);
      if (!next.delete(name)) next.add(name);
      return next;
    });
  };
  const toggleAll = () =>
    setChosen((s) => {
      const next = new Set(s);
      for (const c of shown) {
        if (all) next.delete(c.name);
        else if (next.size < MAX_IMPORT) next.add(c.name);
      }
      return next;
    });

  const submit = async () => {
    setBusy(true);
    try {
      await onAdd(contacts.filter((c) => chosen.has(c.name)));
    } catch (err) {
      setBusy(false);
      Alert.alert("Contacts", errorText(err));
    }
  };

  const close = () => {
    if (!busy) onClose();
  };
  const n = chosen.size;
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[styles.sheet, { backgroundColor: p.bg, paddingBottom: insets.bottom + 12 }]}>
        <Header title="Qui ajouter ?" size={24} right={<IconButton icon="x" label="Fermer" onPress={close} />} />
        <Text style={[type.footnote, { color: p.ink2 }]}>Elio copie le nom et l'anniversaire, rien d'autre. Ceux qui ont un anniversaire sont déjà cochés.</Text>
        <View style={[styles.search, glass(p)]}>
          <Icon name="search" size={18} color={p.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Chercher quelqu'un…"
            placeholderTextColor={p.ink3}
            style={[styles.input, { color: p.ink }]}
            autoCorrect={false}
            clearButtonMode="while-editing"
            keyboardAppearance="dark"
            selectionColor={p.accent}
            accessibilityLabel="Chercher un contact"
          />
        </View>
        <Pressable onPress={toggleAll} hitSlop={8} style={styles.all} accessibilityRole="button">
          <Text style={[type.subhead, { color: p.accent }]}>{all ? "Tout décocher" : "Tout cocher"}</Text>
        </Pressable>
        <FlatList
          data={shown}
          extraData={chosen}
          keyExtractor={(c) => c.name}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          style={styles.list}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => toggle(item.name)}
              style={({ pressed }) => [styles.row, { borderBottomColor: p.line }, pressed && { opacity: 0.6 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: chosen.has(item.name) }}
              accessibilityLabel={item.birthday ? `${item.name}, anniversaire le ${frenchShortDayMonth(item.birthday)}` : item.name}
            >
              <Text style={[type.callout, { color: p.ink, flex: 1 }]} numberOfLines={1}>
                {item.name}
              </Text>
              {item.birthday ? <Text style={[type.footnote, { color: p.ink3 }]}>{frenchShortDayMonth(item.birthday)}</Text> : null}
              <CheckCircle checked={chosen.has(item.name)} size={24} />
            </Pressable>
          )}
        />
        <Button label={n > 1 ? `Ajouter ${n} personnes` : n ? "Ajouter 1 personne" : "Choisis au moins une personne"} onPress={submit} disabled={!n} busy={busy} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: 20, paddingTop: 20 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, height: 46, borderRadius: 23, paddingHorizontal: 16, marginTop: 14 },
  input: { flex: 1, fontFamily: font.regular, fontSize: 15, paddingVertical: 10 },
  all: { alignSelf: "flex-end", paddingVertical: 12 },
  list: { flex: 1, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
});
