import { router } from 'expo-router';
import { Alert, Linking, Platform, Pressable, StyleSheet } from 'react-native';

import { useData, useSettings, useTodayCounts, useUpdateSetting } from '@/data/DataProvider';
import { resetProgress } from '@/data/repo/cards';
import type { Settings } from '@/data/repo/settings';
import { strings } from '@/strings';
import { useTheme } from '@/theme/ThemeProvider';
import { AppText } from '@/ui/AppText';
import { BigCard, Chips, Divider, Row, Section, SwitchRow } from '@/ui/Blocks';
import { formatShortDate } from '@/ui/dates';
import { confirm, notify } from '@/ui/dialogs';
import { Screen } from '@/ui/Screen';

import { BackupError, backupFileName, exportBackup, importBackup, parseBackup } from '@/data/backup';
import { clearPhoneBackup, phoneBackupInfo, phoneBackupSupported, restoreFromPhone, saveToPhone } from '@/data/phoneBackup';
import { words } from '@/data/vocab';
import { FREE_WORDS } from '@/domain/premium';
import { formatTime } from '@/domain/reminders';
import { SITE } from '@/features/about/AboutScreen';
import { runRestore } from '@/features/premium/actions';
import { syncPurchases } from '@/features/premium/purchases';
import { allowNotifications } from '@/features/reminders/notifications';
import { ReminderTimeRow } from '@/features/reminders/ReminderTimeRow';

import { pickBackupFile, saveBackupFile } from './backupFile';

const p = strings.premium;
const r = strings.reminders;
const b = strings.phoneBackup;

const THEMES: { value: Settings['theme']; label: string }[] = [
  { value: 'light', label: strings.settings.light },
  { value: 'dark', label: strings.settings.dark },
  { value: 'system', label: strings.settings.system },
];

/** Settings, laid out like TypeKana's: titled sections of rows in cards, chips, a quiet reset. */
export function SettingsScreen() {
  const { colors } = useTheme();
  const { db, scheduler, notifyChanged } = useData();
  const settings = useSettings();
  const update = useUpdateSetting();
  const { newPerDay } = useTodayCounts();

  const onExport = async () => {
    const now = Date.now();
    try {
      await saveBackupFile(backupFileName(now), JSON.stringify(exportBackup(db, now)));
    } catch {
      notify(strings.backup.exportFailTitle, strings.backup.exportFailBody);
    }
  };
  const onImport = async () => {
    const text = await pickBackupFile().catch(() => null);
    if (text === null) return;
    let backup;
    try {
      backup = parseBackup(text);
    } catch (e) {
      const reason = e instanceof BackupError ? strings.backup.errors[e.message] : undefined;
      notify(strings.backup.failTitle, reason ?? strings.backup.errors.damaged);
      return;
    }
    const studied = backup.cards.length;
    const answers = backup.revlog.filter((r) => !r.deleted).length;
    const body = strings.backup.confirmBody(formatShortDate(backup.exportedAt), studied, answers);
    if (!(await confirm(strings.backup.confirmTitle, body, strings.backup.confirm))) return;
    const summary = importBackup(db, backup, scheduler, Date.now());
    notifyChanged();
    notify(strings.backup.doneTitle, strings.backup.doneBody(summary.cards));
  };

  const onReminder = async (on: boolean) => {
    if (on && !(await allowNotifications().catch(() => false))) {
      if (await confirm(r.deniedTitle, r.deniedBody, r.openSettings)) Linking.openSettings().catch(() => {});
      return;
    }
    update('reminder', { ...settings.reminder, enabled: on });
  };

  // Re-read on every render: the copy changes when the app goes to the background.
  const info = phoneBackupInfo();
  const onPhoneSave = async () => {
    try {
      const saved = await saveToPhone(db, Date.now());
      notifyChanged();
      if (saved) notify(b.savedTitle, b.savedBody);
      else notify(b.nothingTitle, b.nothingBody);
    } catch {
      notify(b.saveFailTitle, b.saveFailBody);
    }
  };
  const onPhoneRestore = async () => {
    if (!info) return;
    const body = strings.backup.confirmBody(formatShortDate(info.savedAt), info.studied, info.answers);
    if (!(await confirm(strings.backup.confirmTitle, body, b.restore))) return;
    const summary = await restoreFromPhone(db, scheduler).catch(() => null);
    notifyChanged();
    if (!summary) return notify(b.failTitle, b.failBody);
    notify(strings.backup.doneTitle, strings.backup.doneBody(summary.cards));
    if (await syncPurchases()) update('premium', true);
  };

  const doReset = () => {
    resetProgress(db, scheduler, Date.now());
    clearPhoneBackup();
    notifyChanged();
  };
  const onReset = () => {
    if (Platform.OS === 'web') {
      // Alert has no buttons on the web.
      if (window.confirm(`${strings.settings.resetTitle}\n${strings.settings.resetBody}`)) doReset();
      return;
    }
    Alert.alert(strings.settings.resetTitle, strings.settings.resetBody, [
      { text: strings.settings.cancel, style: 'cancel' },
      { text: strings.settings.resetConfirm, style: 'destructive', onPress: doReset },
    ]);
  };

  return (
    <Screen title={strings.settings.title} titleJa={strings.settings.titleJa}>
      {/* As in TypeKana: the unlock sits first, in the accent colour, until it's bought. */}
      {settings.premium ? null : (
        <BigCard
          tone="accent"
          watermark="全"
          eyebrow={p.cardEyebrow}
          title={p.cardTitle}
          sub={p.cardSub(FREE_WORDS, words.length)}
          onPress={() => router.push('/premium')}
        />
      )}

      <Section title={strings.settings.study}>
        <Row
          glyph="標"
          label={strings.settings.goal}
          sub={settings.goalDeadline ? strings.settings.goalSub(formatShortDate(settings.goalDeadline), newPerDay) : strings.settings.noGoal}
          onPress={() => router.push('/goal')}
        />
        <Divider />
        <SwitchRow
          glyph="あ"
          label={strings.settings.furigana}
          sub={strings.settings.furiganaSub}
          value={settings.furigana}
          onChange={(v) => update('furigana', v)}
        />
        <Divider />
        <SwitchRow
          glyph="例"
          label={strings.settings.exampleFurigana}
          sub={strings.settings.exampleFuriganaSub}
          value={settings.exampleFurigana}
          onChange={(v) => update('exampleFurigana', v)}
        />
      </Section>

      {Platform.OS === 'web' ? null : (
        <Section title={r.section}>
          <SwitchRow
            glyph="鈴"
            label={r.daily}
            sub={settings.reminder.enabled ? r.dailySub(formatTime(settings.reminder)) : r.offSub}
            value={settings.reminder.enabled}
            onChange={onReminder}
          />
          {settings.reminder.enabled ? (
            <>
              <Divider />
              <ReminderTimeRow value={settings.reminder} onChange={(v) => update('reminder', { ...settings.reminder, ...v })} />
            </>
          ) : null}
        </Section>
      )}

      <Section title={strings.settings.appearance}>
        <Chips options={THEMES} value={settings.theme} onChange={(v) => update('theme', v)} />
      </Section>

      <Section title={p.title}>
        {settings.premium ? (
          <>
            <Row glyph="全" label={p.settingsActive} sub={p.settingsActiveSub(words.length)} />
            <Divider />
          </>
        ) : null}
        <Row glyph="戻" label={p.restore} onPress={() => runRestore((v) => update('premium', v))} />
        {__DEV__ && settings.premium ? (
          <>
            <Divider />
            <Row glyph="鍵" label={p.devLock} sub={p.devLockSub} onPress={() => update('premium', false)} />
          </>
        ) : null}
      </Section>

      <Section title={strings.backup.section}>
        {phoneBackupSupported ? (
          <>
            <Row
              glyph="雲"
              label={b.title}
              sub={info ? b.savedSub(formatShortDate(info.savedAt), info.studied) : b.autoSub}
              onPress={onPhoneSave}
            />
            <Divider />
            {info ? (
              <>
                <Row glyph="復" label={b.restoreRow} sub={b.restoreSub} onPress={onPhoneRestore} />
                <Divider />
              </>
            ) : null}
          </>
        ) : Platform.OS === 'android' ? (
          <>
            <Row glyph="雲" label={b.android} sub={b.androidSub} />
            <Divider />
          </>
        ) : null}
        <Row glyph="出" label={strings.backup.export} sub={strings.backup.exportSub} onPress={onExport} />
        <Divider />
        <Row glyph="入" label={strings.backup.import} sub={strings.backup.importSub} onPress={onImport} />
      </Section>

      <Section title={strings.settings.app}>
        <Row glyph="情" label={strings.settings.about} sub={strings.settings.aboutSub} onPress={() => router.push('/about')} />
        <Divider />
        <Row glyph="秘" label={strings.settings.privacy} sub={strings.settings.privacySub} onPress={() => Linking.openURL(`${SITE}/privacy-policy.html`).catch(() => {})} />
        <Divider />
        <Row glyph="助" label={strings.settings.support} sub={strings.settings.supportSub} onPress={() => Linking.openURL(`${SITE}/support.html`).catch(() => {})} />
      </Section>

      <AppText variant="caption" faint style={styles.hint}>
        {Platform.OS === 'android' ? strings.settings.hintAndroid : strings.settings.hint}
      </AppText>

      <Pressable accessibilityRole="button" onPress={onReset} style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
        <AppText style={[styles.resetText, { color: colors.accent }]}>{strings.settings.reset}</AppText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { textAlign: 'center' },
  reset: { alignItems: 'center', paddingVertical: 12 },
  resetText: { fontSize: 13.5, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
