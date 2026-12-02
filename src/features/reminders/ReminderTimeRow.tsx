import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Platform } from 'react-native';

import { formatTime, type ReminderTime } from '@/domain/reminders';
import { strings } from '@/strings';
import { useTheme } from '@/theme/ThemeProvider';
import { Row } from '@/ui/Blocks';

/**
 * The reminder's time: the system's compact time picker inside the row on iOS, the system
 * clock dialog on Android.
 */
export function ReminderTimeRow({ value, onChange }: { value: ReminderTime; onChange: (v: ReminderTime) => void }) {
  const { colors, scheme } = useTheme();
  const [open, setOpen] = useState(false);
  const date = new Date(2000, 0, 1, value.hour, value.minute);
  const label = formatTime(value);
  const pick = (d: Date) => onChange({ hour: d.getHours(), minute: d.getMinutes() });

  if (Platform.OS === 'ios') {
    return (
      <Row
        glyph="時"
        label={strings.reminders.time}
        trailing={
          <DateTimePicker
            mode="time"
            display="compact"
            value={date}
            accentColor={colors.accent}
            themeVariant={scheme === 'dark' ? 'dark' : 'light'}
            onValueChange={(_e, d) => pick(d)}
          />
        }
      />
    );
  }
  return (
    <>
      <Row glyph="時" label={strings.reminders.time} sub={label} onPress={Platform.OS === 'android' ? () => setOpen(true) : undefined} />
      {open ? (
        <DateTimePicker
          mode="time"
          presentation="dialog"
          is24Hour={!/[AP]M/i.test(label)}
          value={date}
          accentColor={colors.accent}
          onValueChange={(_e, d) => {
            setOpen(false);
            pick(d);
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
