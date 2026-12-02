import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { cloudInfo, cloudSupported, onCloudChange, refreshCloud, restoreFromCloud, saveToCloud, shouldOfferRestore } from '@/data/cloud';
import { useData } from '@/data/DataProvider';
import { totalAnswers } from '@/data/repo/cards';
import { getSetting, setSetting } from '@/data/repo/settings';
import { syncPurchases } from '@/features/premium/purchases';
import { strings } from '@/strings';
import { formatShortDate } from '@/ui/dates';
import { confirm, notify } from '@/ui/dialogs';

const t = strings.cloud;

/**
 * iCloud backup (iOS), mounted once at the root: saves when the app goes to the background and,
 * on a fresh install, offers to bring back the progress found in iCloud.
 */
export function useCloudBackup() {
  const { db, scheduler, notifyChanged } = useData();
  // Listeners outlive renders: read the latest values through a ref.
  const latest = useRef({ db, scheduler, notifyChanged });
  useEffect(() => {
    latest.current = { db, scheduler, notifyChanged };
  });
  const asking = useRef(false);

  const offerRestore = useCallback(async () => {
    const { db, scheduler, notifyChanged } = latest.current;
    if (asking.current) return;
    const info = cloudInfo();
    const checked = getSetting(db, 'cloudChecked');
    if (!shouldOfferRestore(info, totalAnswers(db), checked)) {
      // An iCloud copy no bigger than this phone's progress: nothing to offer, saving is safe.
      if (info && !checked) setSetting(db, 'cloudChecked', true, Date.now());
      return;
    }
    asking.current = true;
    try {
      const yes = await confirm(t.offerTitle, t.offerBody(formatShortDate(info!.savedAt), info!.studied, info!.answers), t.restore);
      if (!yes) {
        setSetting(db, 'cloudChecked', true, Date.now());
        return;
      }
      const summary = await restoreFromCloud(db, scheduler, Date.now());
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
    } finally {
      asking.current = false;
    }
  }, []);

  useEffect(() => {
    if (!cloudSupported) return;
    offerRestore();
    refreshCloud();
    const stopListening = onCloudChange(() => offerRestore());
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'background') saveToCloud(latest.current.db, Date.now()).catch(() => {});
      if (state === 'active') refreshCloud();
    });
    return () => {
      stopListening();
      appState.remove();
    };
  }, [offerRestore]);
}
