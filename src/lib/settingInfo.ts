/**
 * Plain-English explanations for the Advanced network settings: what each one does,
 * when you'd change it, what to watch out for, and what most homes should use.
 */
export interface SettingInfo { what: string; when?: string; watch?: string; rec?: string }

export const SETTING_INFO: Record<string, SettingInfo> = {
  ipv6: {
    what: 'Gives your devices public IPv6 addresses alongside the usual IPv4 ones, when your internet provider supports IPv6.',
    when: 'Keep it on if your provider offers IPv6. Some games, video calls and services connect more directly over it, without going through NAT.',
    watch: 'Changing it restarts every eero. If one device misbehaves on IPv6, it’s usually better to fix that device than to switch IPv6 off for everyone.',
    rec: 'On, if your provider supports IPv6',
  },
  ndproxy: {
    what: 'An IPv6 neighbour-discovery proxy. eero answers IPv6 neighbour requests for your devices, so a single IPv6 network (/64) from your provider can reach devices behind eero.',
    when: 'Only needed when your provider gives you just one /64 instead of a bigger prefix (a /56 or /48), and devices can’t get working IPv6.',
    watch: 'Leave it off if IPv6 already works. eero only lets you change this in the eero app (it ignores changes from other apps), and it restarts every eero.',
    rec: 'Off, unless IPv6 doesn’t work for your devices',
  },
  wan: {
    what: 'How your gateway eero gets online: automatically (DHCP), with a fixed static IP, or with a PPPoE username and password. An optional VLAN tag is needed by some providers.',
    when: 'Only change this if your provider gave you specific settings, such as a static IP plan or a PPPoE login.',
    watch: 'Wrong values take your whole network offline until they’re fixed in the eero app.',
    rec: 'Whatever your provider tells you to use',
  },
  backup: {
    what: 'Internet backup keeps you online when your main connection drops, by switching to a backup connection you set up in the eero app (for example a phone hotspot).',
    when: 'Useful if you work from home or rely on cameras and alarms that need internet all the time.',
    watch: 'eero only lets you turn this on or off, and pick the backup network, in the eero app. Data used on a hotspot counts toward that plan.',
    rec: 'On, if you’ve set up a backup connection',
  },
  zts: {
    what: 'When you plug a new eero (eero 6 or newer) into one of your eeros with an Ethernet cable, it joins your network on its own, without the app.',
    when: 'Handy when you add eeros. Turn it off if you don’t want anyone with physical access to add an eero to your network.',
    rec: 'On',
  },
  mode: {
    what: 'In router mode, eero hands out IP addresses and runs the firewall and NAT. In bridge mode, eero only provides Wi‑Fi and another router does all of that.',
    when: 'Only use bridge mode if you must keep another router in charge, such as a provider gateway you can’t put in bridge mode.',
    watch: 'Bridge mode turns off profiles, pausing, port forwards, reservations, SQM, eero Built-in and eero Plus filtering. Switching restarts every eero.',
    rec: 'Router',
  },
  dhcp: {
    what: 'The range of private addresses eero gives your devices, for example 192.168.4.x.',
    when: 'Change it only if the default range clashes with another network, like a work VPN or a second router in front of eero.',
    watch: 'Every device gets a new address. Reservations and port forwards outside the new range stop working.',
    rec: 'Automatic',
  },
  nat: {
    what: 'Which public port numbers eero uses for outgoing connections. Direct keeps the port the device chose; Randomized picks a hard-to-guess port each time.',
    when: 'Direct gives game consoles an easier, more “open” NAT type. Randomized makes connections a little harder for outsiders to predict.',
    watch: 'Changing it restarts every eero.',
    rec: 'Direct',
  },
  dns: {
    what: 'DNS servers turn website names into addresses. Automatic uses your provider’s servers; custom lets you use Cloudflare, Google, Quad9 or your own, such as a Pi-hole.',
    when: 'Use custom for a filtering service or a local DNS server, or if your provider’s DNS is slow or unreliable.',
    watch: 'eero Plus filters (threat and ad blocking, profile block lists) work through eero’s own DNS filtering. Check they still behave as expected after you change servers.',
    rec: 'Automatic, unless you have a reason to change it',
  },
  caching: {
    what: 'Your eeros remember recent DNS answers, so repeat lookups are answered straight from your network instead of going out to the internet.',
    when: 'Turn it off only for troubleshooting, or if you run a local DNS server that needs to see every lookup.',
    rec: 'On',
  },
  upnp: {
    what: 'Universal Plug and Play lets devices such as game consoles, Plex or video-call apps open the ports they need on their own, without manual port forwards.',
    when: 'On helps online gaming (open NAT) and peer-to-peer apps just work.',
    watch: 'Any device on your network can open ports, including a compromised one. For full control, turn it off and use port forwarding instead.',
    rec: 'On for most homes',
  },
  sqm: {
    what: 'Smart queue management keeps traffic flowing fairly, so calls and games stay responsive while someone else downloads or uploads big files.',
    when: 'Great if your internet gets laggy when it’s busy.',
    watch: 'On very fast connections it can shave a little off the top of a speed test. Not available in bridge mode.',
    rec: 'On',
  },
  ddns: {
    what: 'Dynamic DNS gives your network a hostname that follows your public IP address when it changes, so you can reach things at home by name.',
    when: 'Only needed if you host something at home (a VPN, cameras, Plex) and your provider changes your IP from time to time.',
    rec: 'Off, unless you host something at home',
  },
  steering: {
    what: 'eero moves capable devices to the best eero and band (for example from 2.4 GHz up to 5 or 6 GHz) based on signal and how busy each eero is.',
    when: 'Turn it off only if one device keeps dropping or bouncing between eeros.',
    rec: 'On',
  },
  ft: {
    what: 'Fast roaming (802.11r) lets phones and laptops hand over between eeros quicker as you move around, so calls don’t drop.',
    when: 'Most useful in homes with several eeros.',
    watch: 'A few older devices, such as some printers and smart plugs, won’t connect with it on.',
    rec: 'On, unless an older device can’t connect',
  },
  mlo: {
    what: 'Multi-link operation lets Wi‑Fi 7 devices use more than one band at the same time for extra speed and steadier connections.',
    when: 'Worth turning on if you have Wi‑Fi 7 phones or laptops.',
    watch: 'Changing it restarts every eero. A few early Wi‑Fi 7 devices have MLO bugs; turn it off if one struggles.',
    rec: 'On, if you have Wi‑Fi 7 devices',
  },
  legacy: {
    what: 'Switches your eeros to older Wi‑Fi settings so very old 802.11a/b/g devices can connect.',
    watch: 'It slows Wi‑Fi down for every device, not just the old ones.',
    rec: 'Off',
  },
  power: {
    what: 'Eco power saving lowers how much power your eeros use while the network is quiet, by switching off some of their radios.',
    watch: 'Wi‑Fi can blip for a few seconds when it switches, and range and top speed drop while it’s saving power.',
    rec: 'Off, for the best performance',
  },
  powersched: {
    what: 'Turns power saving on only during the times you choose, such as overnight.',
    when: 'A good middle ground if you want lower power use without affecting the day.',
    rec: 'Optional',
  },
  thread: {
    what: 'Turns your eeros into a Thread border router, so Thread and Matter smart home devices (locks, sensors, lights) can reach your network and the internet.',
    when: 'Keep it on if you have any Thread or Matter accessories.',
    watch: 'Turning it off makes those accessories stop responding.',
    rec: 'On, if you use smart home devices',
  },
  threadsync: {
    what: 'Shares this Thread network’s credentials with your phone’s keychain, so Apple Home or Google Home can add new Thread devices to it.',
    watch: 'Without it, phones may create a separate Thread network instead of joining eero’s.',
    rec: 'On',
  },
  builtin: {
    what: 'With eero Built-in, compatible Amazon Echo devices act as extra mesh points that extend your Wi‑Fi.',
    when: 'Helpful for patchy rooms where you already have an Echo.',
    watch: 'Echo devices add less speed than a real eero. Needs a linked Amazon account and router mode.',
    rec: 'Optional',
  },
  amazon: {
    what: 'Linking your Amazon account enables Alexa control of your network, eero Built-in on Echo devices, and Frustration-Free Setup for new Amazon devices.',
    watch: 'Linking happens in the eero app. Unlinking stops all three on this network.',
  },
  zigbee: {
    what: 'eeros with a Zigbee radio can act as a smart home hub for Zigbee bulbs, plugs and sensors, controlled through Alexa.',
    when: 'Put your Zigbee device into pairing mode, then start discovery here. Finish setup in the Alexa app.',
  },
  homekit: {
    what: 'HomeKit-enabled routers can limit which services each HomeKit accessory is allowed to reach.',
    watch: 'eero no longer offers this on most networks; Zero+ only shows its status.',
  },
  malware: {
    what: 'Checks every website lookup against eero’s list of malware, phishing and scam sites, and blocks the bad ones for every device.',
    when: 'A sensible safety net for any home, especially with kids or smart devices.',
    rec: 'On (needs eero Plus)',
  },
  adblock: {
    what: 'Blocks ad and tracker domains for every device on your network, including smart TVs and apps where normal ad blockers can’t run.',
    watch: 'Some sites and apps break when their ad servers are blocked. You can instead turn it on just for certain profiles in the eero app.',
    rec: 'Optional (needs eero Plus)',
  },
};
