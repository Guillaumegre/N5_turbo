import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useData } from '@/data/DataProvider';
import { phoneBackupInfo, phoneBackupSupported, restoreFromPhone, saveToPhone, shouldOfferRestore } from '@/data/phoneBackup';
import { totalAnswers } from '@/data/repo/cards';
import { getSetting, setSetting } from '@/data/repo/settings';
import { syncPurchases } from '@/features/premium/purchases';
import { strings } from '@/strings';
import { formatShortDate } from '@/ui/dates';
import { confirm, notify } from '@/ui/dialogs';

const t = strings.phoneBackup;

/**
 * Automatic backup (iOS), mounted once at the root: saves when the app goes to the background
 * and, on a fresh install, offers to bring back the progress of the deleted app.
 */
export function usePhoneBackup() {
  const { db, scheduler, notifyChanged } = useData();
  // The listener outlives renders: read the latest values through a ref.
  const latest = useRef({ db, scheduler, notifyChanged });
  useEffect(() => {
    latest.current = { db, scheduler, notifyChanged };
  });

  const offerRestore = useCallback(async () => {
    const { db, scheduler, notifyChanged } = latest.current;
    const info = phoneBackupInfo();
    if (!info || !shouldOfferRestore(info, totalAnswers(db), getSetting(db, 'backupChecked'))) return;
    try {
      const yes = await confirm(t.offerTitle, t.offerBody(formatShortDate(info.savedAt), info.studied, info.answers), t.restore);
      if (!yes) {
        setSetting(db, 'backupChecked', true, Date.now());
        return;
      }
      const summary = await restoreFromPhone(db, scheduler);
      notifyChanged();
      if (!summary) return notify(t.failTitle, t.failBody);
      router.replace('/');
      notify(strings.backup.doneTitle, strings.backup.doneBody(summary.cards));
      // A new install has a new anonymous store ID: find the purchase again, without a prompt.
      if (await syncPurchases()) {
        setSetting(latest.current.db, 'premium', true, Date.now());
        latest.current.notifyChanged();
      }
    } catch {
      notify(t.failTitle, t.failBody);
    }
  }, []);

  useEffect(() => {
    if (!phoneBackupSupported) return;
    offerRestore();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') saveToPhone(latest.current.db, Date.now()).catch(() => {});
    });
    return () => appState.remove();
  }, [offerRestore]);
}
