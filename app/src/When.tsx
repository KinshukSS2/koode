import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api, Trip } from './api';
import { useColors } from './theme';
import { Button, Chip, Problem, Sheet, Stepper, T } from './ui';
import { clock, day, DAY, dayStart, useAction } from './util';

const HOUR = 3_600_000;
export const isPast = (at: number) => at < Date.now() - HOUR;

// Day and time, always in Kerala time, even on a phone that's still abroad.
export function When({ at, setAt, airport }: { at: number; setAt: (ms: number) => void; airport: boolean }) {
  const c = useColors();
  const start = dayStart(at);
  const mins = Math.round((at - start) / 60_000);
  const days = Array.from({ length: 7 }, (_, i) => dayStart(Date.now()) + i * DAY);
  // Steps wrap around the clock without changing the day.
  const step = (by: number) => setAt(start + ((mins + by + 1440) % 1440) * 60_000);
  return (
    <>
      <View style={{ gap: 6 }}>
        <T w="medium" size={15}>{airport ? 'Landing day' : 'Arrival day'}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {days.map((d) => <Chip key={d} label={day(d)} on={d === start} onPress={() => setAt(d + mins * 60_000)} />)}
        </ScrollView>
      </View>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Stepper label="Hour" value={0} text={clock(at).replace(/:\d+/, '')} onStep={(by) => step(by * 60)} />
          <Stepper label="Minutes" value={0} text={String(mins % 60).padStart(2, '0')} onStep={(by) => step((((mins % 60) + by * 15 + 60) % 60) - (mins % 60))} />
        </View>
        <T size={15} color={isPast(at) ? c.warn : c.dim}>{isPast(at) ? 'That time has already passed.' : `${day(at)}, ${clock(at)}, Kerala time.`}</T>
      </View>
    </>
  );
}

// For a delayed or early arrival.
export function ChangeTime({ trip, open, onClose, onDone, note }: { trip: Trip; open: boolean; onClose: () => void; onDone: () => Promise<unknown>; note: string }) {
  return (
    <Sheet open={open} onClose={onClose} title={trip.origin.kind === 'airport' ? 'Change your landing time' : 'Change your arrival time'}>
      {open && <Form trip={trip} onClose={onClose} onDone={onDone} note={note} />}
    </Sheet>
  );
}
function Form({ trip, onClose, onDone, note }: { trip: Trip; onClose: () => void; onDone: () => Promise<unknown>; note: string }) {
  const c = useColors();
  const [at, setAt] = useState(trip.readyAt);
  const { busy, error, run } = useAction();
  const save = () => run('time', async () => {
    await api('PUT', `/trips/${trip.id}`, { readyAt: at });
    await onDone();
    onClose();
  });
  return (
    <>
      <When at={at} setAt={setAt} airport={trip.origin.kind === 'airport'} />
      {!!note && <T size={15} color={c.dim}>{note}</T>}
      <Problem text={error} />
      <Button label="Save new time" busy={busy === 'time'} disabled={isPast(at) || at === trip.readyAt} onPress={save} />
      <Button kind="soft" label="Go back" onPress={onClose} />
    </>
  );
}
