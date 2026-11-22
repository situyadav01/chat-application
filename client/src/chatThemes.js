export const chatThemes = {
  sage: { name: 'Sage', light: { bg: '#E6EDE7', out: '#CFE3D5', in: '#FFFFFF', header: '#F4F8F5', text: '#1E2A23', dots: 'rgba(63,102,82,.10)' }, dark: { bg: '#0E1813', out: '#1F4D3A', in: '#1B2A22', header: '#121F18', text: '#E9EEEB', dots: 'rgba(141,176,156,.08)' } },
  classic: { name: 'Classic Green', light: { bg: '#EFEAE2', out: '#D9FDD3', in: '#FFFFFF', header: '#F7F4EE', text: '#1E2A23', dots: 'rgba(120,100,60,.10)' }, dark: { bg: '#0B141A', out: '#005C4B', in: '#202C33', header: '#111B21', text: '#E9EEEB', dots: 'rgba(255,255,255,.05)' } },
  ocean: { name: 'Ocean', light: { bg: '#E3EEF5', out: '#CDE6F7', in: '#FFFFFF', header: '#F1F7FB', text: '#1B2833', dots: 'rgba(40,100,150,.10)' }, dark: { bg: '#0D1A24', out: '#1D4E73', in: '#1B2833', header: '#101F2B', text: '#E9EEF2', dots: 'rgba(120,180,230,.07)' } },
  lavender: { name: 'Lavender', light: { bg: '#ECE8F4', out: '#DDD3F1', in: '#FFFFFF', header: '#F6F3FA', text: '#26203A', dots: 'rgba(100,80,160,.10)' }, dark: { bg: '#151120', out: '#473A72', in: '#231D33', header: '#1A1528', text: '#EDEAF4', dots: 'rgba(180,160,240,.07)' } },
  sunset: { name: 'Sunset', light: { bg: '#F6ECE4', out: '#F9D9C2', in: '#FFFFFF', header: '#FBF5F0', text: '#3A2418', dots: 'rgba(180,100,50,.10)' }, dark: { bg: '#1E1511', out: '#7A4426', in: '#2B201A', header: '#241913', text: '#F4ECE6', dots: 'rgba(240,170,120,.07)' } },
}

export function chatThemeVariables(themeId = 'sage', mode = 'light') {
  const palette = (chatThemes[themeId] || chatThemes.sage)[mode === 'dark' ? 'dark' : 'light']
  return { '--chat-bg': palette.bg, '--bubble-out': palette.out, '--bubble-in': palette.in, '--hd': palette.header, '--tx': palette.text, '--dots': palette.dots }
}
