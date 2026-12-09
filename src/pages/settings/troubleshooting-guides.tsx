/**
 * The troubleshooting page's guided fixes ("What's going wrong?") and the eero light guide: what
 * Zero+ sees for each problem, one-click fixes and steps to try. Shown by Troubleshooting.tsx.
 */
import { type ReactNode } from 'react';
import { Activity, BatteryWarning, Gamepad2, Gauge, Globe, HeartPulse, Lightbulb, Power, Router, Smartphone, TriangleAlert, WifiOff, Wifi, Wrench } from 'lucide-react';
import { deviceName, isOnline, timeAgo } from '../../lib/format';
import { Button } from '../../components/ui';

const DAY = 86400e3;
/** 3 h → "3 hours", 6 d → "6 days" */
export function daysText(ms: number) {
  const h = Math.round(ms / 3600e3);
  if (h < 48) return `${Math.max(1, h)} hour${h === 1 ? '' : 's'}`;
  const d = Math.round(ms / DAY);
  return `${d} day${d === 1 ? '' : 's'}`;
}

export interface Ctx {
  facts: any; net: any; prefs: any; go(p: string): void; speedtest: { running: boolean; run(): Promise<void> };
  restartNetwork(): void; runDiag(s: string): void; busy: string | null;
}
export interface Problem { id: string; label: string; icon: any; intro: string; seen?(c: Ctx): (ReactNode | false | null | undefined)[]; actions(c: Ctx): ReactNode; steps: ReactNode[] }

export const PROBLEMS: Problem[] = [
  {
    id: 'down', label: 'Internet is down', icon: Globe,
    intro: 'Nothing loads on any device. Work from the modem inwards.',
    seen: ({ facts }) => [
      facts.ispUp === false ? <><b>Your gateway eero reports no internet.</b> The problem is between it and your provider.</> : facts.ispUp ? <>eero reports your internet is <b>up</b> right now. If one device has no internet, see “One device won’t connect”.</> : null,
      facts.gateway && <>Gateway eero <b>{facts.gateway.location}</b> is {isOnline(facts.gateway.status) ? 'online' : <b>offline</b>}.</>,
    ],
    actions: ({ runDiag, restartNetwork, busy }) => <>
      <Button size="sm" icon={HeartPulse} onClick={() => runDiag('internet_offline')}>Run eero diagnostics</Button>
      <Button size="sm" icon={Power} loading={busy === 'reboot'} onClick={restartNetwork}>Restart network</Button>
    </>,
    steps: [
      <>Look at your <b>modem or NBN connection box</b>. If its online or internet light is off or red, the fault is with your provider; check their outage page.</>,
      <><b>Power-cycle in order:</b> switch off the modem and the gateway eero, wait 30 seconds, turn the modem on and wait 2–3 minutes for its lights to settle, then turn the gateway eero on.</>,
      <>Check the <b>Ethernet cable</b> between the modem and the gateway eero is clicked in at both ends. Try a different cable or port if you have one.</>,
      <>If your provider uses PPPoE or a VLAN, check <b>Advanced network → Provider (WAN) settings</b> match what they gave you.</>,
      <>Plug a computer straight into the modem. If it has no internet either, <b>call your provider</b>; if it works, the problem is the eero side.</>,
    ],
  },
  {
    id: 'slow', label: 'Internet is slow', icon: Gauge,
    intro: 'Pages and streams are sluggish. First find out whether it’s your provider or your Wi‑Fi.',
    seen: ({ facts, prefs, net }) => [
      facts.down != null && <>Last speed test: <b>{Math.round(facts.down)} / {Math.round(facts.up ?? 0)} Mbps</b> {timeAgo(net?.speed?.date)}{prefs.planDown ? <> ({Math.round((facts.down / prefs.planDown) * 100)}% of your {prefs.planDown} Mbps plan)</> : null}.</>,
      facts.topUser && <>Biggest data user today: <b>{facts.topUser.name}</b>.</>,
      net && <>Smart queue management (SQM) is <b>{net.sqm ? 'on' : 'off'}</b>.</>,
    ],
    actions: ({ speedtest, go }) => <>
      <Button size="sm" icon={Gauge} loading={speedtest.running} onClick={speedtest.run}>Run speed test</Button>
      <Button size="sm" icon={Activity} onClick={() => go('activity')}>See who’s using data</Button>
      <Button size="sm" icon={Wrench} onClick={() => go('advanced')}>SQM setting</Button>
    </>,
    steps: [
      <>Run a speed test here. eero tests at the gateway, so <b>if it’s close to your plan, your provider is fine</b> and the slowness is Wi‑Fi or a busy device.</>,
      <>Run a speed test on the slow device too (for example at speedtest.net). Much lower than eero’s result means a <b>Wi‑Fi or device problem</b>.</>,
      <>Check <b>Activity</b> for big downloads, cloud backups or game updates eating the connection, and pause them if needed.</>,
      <>Turn on <b>Optimize for conferencing & gaming (SQM)</b> so busy moments don’t slow everyone else down.</>,
      <>Restart the network if it’s been running a long time, and make sure eeroOS is up to date.</>,
      <>If eero’s own speed test is well below your plan at several times of day, <b>raise it with your provider</b> and quote the results.</>,
    ],
  },
  {
    id: 'drops', label: 'Wi‑Fi keeps dropping', icon: WifiOff,
    intro: 'Connections cut out for a moment. Work out whether it’s every device or just one.',
    seen: ({ facts }) => [
      facts.offline.length ? <><b>{facts.offline.map((e: any) => e.location).join(', ')}</b> {facts.offline.length === 1 ? 'is' : 'are'} offline right now.</> : <>All eeros are online.</>,
      facts.weakMesh.length > 0 && <>Weak mesh link: <b>{facts.weakMesh.map((e: any) => `${e.location} (${e.mesh_quality_bars}/5)`).join(', ')}</b>.</>,
      facts.uptime != null && <>Your gateway eero last restarted <b>{daysText(facts.uptime)} ago</b>.</>,
    ],
    actions: ({ runDiag, restartNetwork, go, busy }) => <>
      <Button size="sm" icon={HeartPulse} onClick={() => runDiag('connection_drops')}>Run eero diagnostics</Button>
      <Button size="sm" icon={Wifi} onClick={() => go('signal')}>Check signal</Button>
      <Button size="sm" icon={Power} loading={busy === 'reboot'} onClick={restartNetwork}>Restart network</Button>
    </>,
    steps: [
      <><b>One device or all?</b> If only one device drops, forget the Wi‑Fi on it and rejoin, restart it and update its software.</>,
      <>Watch the eero lights when it happens. <b>Blinking white</b> means it’s restarting or updating; <b>red</b> means it lost its connection.</>,
      <>Keep eeros away from microwaves, cordless phone bases, fish tanks, mirrors and metal, up off the floor and out in the open.</>,
      <>If an extra eero has a weak mesh link, move it closer to another eero or connect it with Ethernet.</>,
      <>If an older device drops when you walk around, try turning off <b>Fast roaming (802.11r)</b> in Advanced network for a day to see if it helps.</>,
    ],
  },
  {
    id: 'device', label: 'One device won’t connect', icon: Smartphone,
    intro: 'Everything else works, but one phone, laptop or gadget won’t get online.',
    seen: ({ facts }) => [
      facts.paused.length ? <><b>{facts.paused.length}</b> device{facts.paused.length === 1 ? ' is' : 's are'} paused or blocked: {facts.paused.slice(0, 4).map(deviceName).join(', ')}.</> : <>No devices are paused or blocked.</>,
    ],
    actions: ({ go }) => <>
      <Button size="sm" icon={Smartphone} onClick={() => go('devices')}>Open Devices</Button>
      <Button size="sm" icon={Wifi} onClick={() => go('wifi')}>Wi‑Fi password & QR code</Button>
    </>,
    steps: [
      <>On the Devices page, check the device isn’t <b>paused, blocked</b> or in a paused profile.</>,
      <>On the device, <b>forget the Wi‑Fi network</b> and join again. The QR code on the Wi‑Fi page saves typing the password.</>,
      <>Restart the device and install any software updates.</>,
      <>Move it close to an eero while it connects. Very old or 2.4 GHz-only gadgets sometimes need <b>Legacy compatibility</b> turned on, or Fast roaming turned off, while they join.</>,
      <>Phones with <b>private Wi‑Fi addresses</b> show up as a new device after rejoining. That’s normal; rename it on the Devices page.</>,
    ],
  },
  {
    id: 'weak', label: 'Weak signal in a room', icon: BatteryWarning,
    intro: 'Wi‑Fi is fine near the eeros but poor in one part of the house.',
    seen: ({ facts }) => [
      facts.weakDevices.length ? <>Devices with a weak signal now: <b>{facts.weakDevices.slice(0, 4).map(deviceName).join(', ')}</b>{facts.weakDevices.length > 4 ? '…' : ''}.</> : <>No connected devices have a weak signal right now.</>,
      facts.weakMesh.length > 0 && <>Weak mesh link: <b>{facts.weakMesh.map((e: any) => e.location).join(', ')}</b>.</>,
    ],
    actions: ({ go }) => <>
      <Button size="sm" icon={Wifi} onClick={() => go('signal')}>Signal by room</Button>
      <Button size="sm" icon={Router} onClick={() => go('map')}>Network map</Button>
    </>,
    steps: [
      <>Place eeros <b>no more than about two rooms apart</b>, in the open, around waist to shoulder height, not in cupboards or behind the TV.</>,
      <>Move the nearest eero <b>halfway</b> between the gateway and the weak room, rather than right into it.</>,
      <>Brick, concrete, stone, mirrors, fish tanks and foil-backed insulation block Wi‑Fi. Try to place eeros so the signal goes around them.</>,
      <>Connect eeros with <b>Ethernet</b> where you can. A wired link is faster and steadier than a wireless one.</>,
      <>Large or multi-storey homes often need one more eero.</>,
    ],
  },
  {
    id: 'lag', label: 'Lag in games or calls', icon: Gamepad2,
    intro: 'Speed tests look fine but games stutter or video calls freeze.',
    seen: ({ net }) => net ? [
      <>Smart queue management (SQM) is <b>{net.sqm ? 'on' : 'off'}</b>.</>,
      <>UPnP is <b>{net.upnp ? 'on' : 'off'}</b>, NAT port mode is <b>{net.nat_port_randomization ? 'Randomized' : 'Direct'}</b>.</>,
    ] : [],
    actions: ({ go, speedtest }) => <>
      <Button size="sm" icon={Wrench} onClick={() => go('advanced')}>SQM & UPnP settings</Button>
      <Button size="sm" icon={Router} onClick={() => go('reservations')}>Port forwarding</Button>
      <Button size="sm" icon={Gauge} loading={speedtest.running} onClick={speedtest.run}>Speed test</Button>
    </>,
    steps: [
      <>Turn on <b>SQM</b>. It’s the biggest single fix for lag when other people are using the internet.</>,
      <>Use <b>Ethernet</b> for consoles and gaming PCs if you can, or keep them near an eero.</>,
      <>Console says Strict or Moderate NAT? Keep <b>UPnP on</b>, or reserve the console’s IP and forward the game’s ports on Reservations & ports.</>,
      <>Pause big downloads and cloud backups during calls and matches.</>,
      <>Keep NAT port mode on <b>Direct</b> for gaming.</>,
    ],
  },
  {
    id: 'smart', label: 'Smart home device won’t join', icon: Lightbulb,
    intro: 'A plug, bulb, camera or sensor fails during setup.',
    actions: ({ go }) => <>
      <Button size="sm" icon={Wrench} onClick={() => go('advanced')}>Thread & Wi‑Fi options</Button>
    </>,
    steps: [
      <>Most smart gadgets use <b>2.4 GHz</b>. eero puts every band under one name, and they normally find it; just stay <b>close to an eero</b> during setup.</>,
      <>Turn <b>mobile data off</b> on your phone during setup so the app doesn’t lose the device when the phone switches networks.</>,
      <>If setup keeps failing, temporarily turn off <b>Fast roaming (802.11r)</b> in Advanced network, set the device up, then turn it back on.</>,
      <>For <b>Thread or Matter</b> devices, check Thread border router and credential sharing are on in Advanced network.</>,
      <>Zigbee devices pair through the Alexa app when your eero has a Zigbee radio.</>,
    ],
  },
  {
    id: 'red', label: 'An eero light is red', icon: TriangleAlert,
    intro: 'Red means that eero has lost its connection.',
    seen: ({ facts }) => [
      facts.offline.length ? <>Offline now: <b>{facts.offline.map((e: any) => e.location).join(', ')}</b>.</> : <>eero reports all your eeros online right now.</>,
    ],
    actions: ({ runDiag, go }) => <>
      <Button size="sm" icon={HeartPulse} onClick={() => runDiag('eeros_red')}>Run eero diagnostics</Button>
      <Button size="sm" icon={Router} onClick={() => go('eeros')}>Open eeros</Button>
    </>,
    steps: [
      <>On the <b>gateway</b> eero, red means no internet. Follow the “Internet is down” steps.</>,
      <>On any <b>other</b> eero, red means it can’t reach the rest of your mesh. Move it closer to another eero, or check its Ethernet cable if it’s wired.</>,
      <>Unplug it for 10 seconds and plug it back in. Give it 2–3 minutes to come back.</>,
      <>Still red? Run eero diagnostics, then try a soft reset (see the reset guide below).</>,
    ],
  },
];

export const LEDS = [
  { cls: 'white', label: 'Solid white', meaning: 'Connected and working normally.' },
  { cls: 'white blink', label: 'Blinking white', meaning: 'Starting up, restarting or installing an update. Give it a few minutes.' },
  { cls: 'blue blink', label: 'Blinking blue', meaning: 'Ready to be set up in the eero app.' },
  { cls: 'blue', label: 'Solid blue', meaning: 'Connected to the eero app during setup.' },
  { cls: 'yellow blink', label: 'Flashing yellow', meaning: 'Soft reset in progress.' },
  { cls: 'red', label: 'Solid red', meaning: 'Lost connection: no internet on the gateway, or can’t reach the mesh on other eeros.' },
  { cls: 'off', label: 'No light', meaning: 'The status light is turned off (eeros page), or the eero has no power.' },
];
