/** Names and descriptions for eero's own alert settings (Account page and the bell's eero tab). */
export const ALERT_LABELS: Record<string, [string, string]> = {
  'device.new': ['New device joins', 'Alerts when a device connects to your network for the first time.'],
  'device.restrict.new.private': ['New private-address device', 'Alerts when a device using a private (random) MAC joins.'],
  'network.updated': ['Network updated', 'When your eeros finish an eeroOS update.'],
  'network.scheduledUpdate.earlyNotification': ['Update coming up', 'A heads-up before a scheduled update.'],
  'network.scheduledUpdate.lateNotification': ['Update starting soon', 'A reminder shortly before a scheduled update.'],
  'network.dataUsageReport': ['Data usage report', 'A regular summary of how much data your network used.'],
  'permissions.updates': ['Admin changes', 'When someone is added to or removed from this network.'],
  'port.security.blocked': ['Port security blocked a device', 'When an Ethernet port blocks something plugged into it.'],
};
export const alertKeys = (s: any) => Object.keys(s ?? {}).filter((k) => typeof s[k] === 'boolean' && !/^(premium|backup)\./.test(k));
