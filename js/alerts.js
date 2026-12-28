// Notifications on this phone. The daily check in alerts/ sends them; this only asks permission and says where to send.
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

const TELL = 'https://api.github.com/repos/jordynbee92/watchlist/actions/workflows/added.yml/dispatches';

export function createAlerts({prefs, fetcher = (...a) => fetch(...a), sw = navigator.serviceWorker, permission = window.Notification, able = 'PushManager' in window && 'Notification' in window && !!navigator.serviceWorker}) {
  const id = () => { let v = prefs.get('phone'); if (!v) prefs.set('phone', v = 'p' + crypto.randomUUID().replaceAll('-', '')); return v; };
  // Where to reach this phone. The address can change by itself, so the app asks again each time it opens.
  async function address(key) {
    const {pushManager} = await sw.ready, options = {userVisibleOnly: true, applicationServerKey: bytes(key)};
    let s = await pushManager.getSubscription();
    if (s && prefs.get('alertKey') !== key) { await s.unsubscribe(); s = null; }  // made for an older sending key
    s ||= await pushManager.subscribe(options);
    prefs.set('alertKey', key);
    const {endpoint, keys} = s.toJSON();
    return {endpoint, keys: {p256dh: keys.p256dh, auth: keys.auth}};
  }
  return {
    able, id, address,
    // Starts the run that tells the other phones. An iPhone cannot send to another one itself. True if GitHub took it, false if it refused the key.
    async tell(key) {
      const r = await fetcher(TELL, {method: 'POST', keepalive: true, headers: {Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json'}, body: JSON.stringify({ref: 'main'})});
      if (r.ok) return true;
      if ([401, 403, 404].includes(r.status)) return false;
      throw new Error('GitHub answered ' + r.status);
    },
    isOn: () => able && !!prefs.get('alerts') && permission.permission === 'granted',
    // Has to be called straight from a tap, or an iPhone refuses to ask.
    async turnOn(key) {
      if (await permission.requestPermission() !== 'granted') throw Object.assign(new Error('not allowed'), {code: 'denied'});
      const a = await address(key);
      prefs.set('alerts', true);
      return a;
    },
    async turnOff() {
      prefs.set('alerts', false);
      try { await (await (await sw.ready).pushManager.getSubscription())?.unsubscribe(); } catch {}  // the list forgets this phone either way
    }
  };
}
