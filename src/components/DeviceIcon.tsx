import {
  Camera, Cpu, Gamepad2, Laptop, Lightbulb, Monitor, Printer, Smartphone, Speaker, Tablet, Thermometer, Tv, Watch, type LucideIcon,
} from 'lucide-react';
import { StatusDot } from './ui';

const MAP: Record<string, LucideIcon> = {
  phone: Smartphone, mobile: Smartphone, smartphone: Smartphone,
  tablet: Tablet,
  computer: Laptop, laptop: Laptop, desktop: Monitor,
  tv: Tv, streaming: Tv, media: Tv,
  speaker: Speaker, audio: Speaker,
  watch: Watch, wearable: Watch,
  game_console: Gamepad2, gaming: Gamepad2,
  camera: Camera, security: Camera,
  printer: Printer,
  thermostat: Thermometer,
  iot: Lightbulb, smart_home: Lightbulb, light: Lightbulb,
  // eero's own device_type values
  laptop_computer: Laptop, desktop_computer: Monitor, unknown_computer: Laptop, e_reader: Tablet,
  television: Tv, media_streamer: Tv, cable_box: Tv, security_camera: Camera, door_bell: Camera,
  digital_assistant: Speaker, plug: Lightbulb, hub: Lightbulb,
};

/** eero's device_type values, for the "Device type" picker. */
export const DEVICE_TYPES: { value: string; label: string }[] = [
  ['generic', 'Other'], ['phone', 'Phone'], ['tablet', 'Tablet'], ['e_reader', 'E-reader'], ['watch', 'Watch'],
  ['laptop_computer', 'Laptop'], ['desktop_computer', 'Desktop computer'], ['printer', 'Printer'], ['hard_drive', 'Storage drive'],
  ['television', 'TV'], ['media_streamer', 'Streaming device'], ['game_console', 'Game console'], ['audio', 'Speaker / audio'],
  ['cable_box', 'Cable box'], ['remote', 'Remote'], ['digital_assistant', 'Smart speaker'], ['thermostat', 'Thermostat'],
  ['plug', 'Smart plug'], ['light', 'Light'], ['security_camera', 'Security camera'], ['door_bell', 'Doorbell'],
  ['door_lock', 'Door lock'], ['hub', 'Smart home hub'], ['smoke_detector', 'Smoke detector'], ['alarm_system', 'Alarm system'],
  ['garage_door', 'Garage door'], ['sprinkler', 'Sprinkler'], ['vacuum', 'Robot vacuum'], ['air_conditioner', 'Air conditioner'],
  ['air_purifier', 'Air purifier'], ['fan', 'Fan'], ['refrigerator', 'Refrigerator'], ['oven', 'Oven'],
  ['washer_dryer', 'Washer / dryer'], ['coffee_maker', 'Coffee maker'],
].map(([value, label]) => ({ value, label }));

export function deviceIcon(d: any): LucideIcon {
  const t = String(d?.device_type ?? '').toLowerCase();
  return MAP[t] ?? Cpu;
}

export function DeviceIcon({ d, size = 16, status = true }: { d: any; size?: number; status?: boolean }) {
  const Icon = deviceIcon(d);
  const tone = d?.blacklisted ? 'bad' : d?.paused ? 'warn' : d?.connected ? 'good' : 'off';
  return (
    <span className="dev-ico">
      <Icon size={size} />
      {status && <StatusDot tone={tone} />}
    </span>
  );
}
