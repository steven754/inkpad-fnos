// Chrome match patterns don't distinguish ports. Check the exact origin in the content script.
chrome.action.onClicked.addListener(async (tab) => {
  const url = new URL(tab.url)
  if (!['http:', 'https:'].includes(url.protocol)) return
  const origin = url.origin,
    pattern = url.protocol + '//' + url.hostname + '/*'
  const badge = (text) => chrome.action.setBadgeText({ tabId: tab.id, text })
  try {
    if (!(await chrome.permissions.request({ origins: [pattern] })))
      return badge('×')
    const { sites = {} } = await chrome.storage.local.get('sites')
    if (sites[origin]) {
      await chrome.scripting.unregisterContentScripts({
        ids: [sites[origin].id],
      })
      delete sites[origin]
      await chrome.storage.local.set({ sites })
      if (!Object.values(sites).some((x) => x.pattern === pattern))
        await chrome.permissions.remove({ origins: [pattern] })
      return badge('OFF')
    }
    const id = 'ink-' + crypto.randomUUID()
    await chrome.scripting.registerContentScripts([
      { id, matches: [pattern], js: ['menu.js'], persistAcrossSessions: true },
    ])
    sites[origin] = { id, pattern }
    await chrome.storage.local.set({ sites })
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['menu.js'],
    })
    await badge('ON')
  } catch {
    await badge('!')
  }
})
