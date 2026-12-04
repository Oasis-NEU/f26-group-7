// Live updates (Supabase Realtime) reconnect by themselves after a drop
// (Wi-Fi blips, a laptop waking up), but anything that changed meanwhile
// was never sent. Pass afterDrop(reload) to a channel's .subscribe(): once
// the channel is back after a drop, `reload` runs so the page catches up.
export function afterDrop(reload) {
  let dropped = false
  return (status) => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      dropped = true
    } else if (status === 'SUBSCRIBED' && dropped) {
      dropped = false
      reload()
    }
  }
}
