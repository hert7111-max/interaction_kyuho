import { createClient } from '@supabase/supabase-js'
import './guestbook.css'

type Entry = {
  id: string
  name: string
  message: string
  created_at: string
}

type GuestbookDatabase = {
  public: {
    Tables: {
      guestbook_entries: {
        Row: Entry
        Insert: Pick<Entry, 'name' | 'message'>
        Update: never
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
  }
}

document.querySelector('#app')!.innerHTML = `
  <main class="guestbook">
    <header class="guestbook-header">
      <a href="./">홈으로</a>
      <h1>방명록</h1>
    </header>
    <div class="guestbook-console">
      <div class="guestbook-console-left" aria-hidden="true">
        <span class="guestbook-led"></span>
        <span class="guestbook-dpad"></span>
      </div>
      <div class="guestbook-bezel">
        <div class="guestbook-display">
          <form id="guestbook-form">
            <label for="guestbook-name">이름</label>
            <input id="guestbook-name" name="name" autocomplete="nickname" required maxlength="30" placeholder="이름을 입력하세요">
            <label for="guestbook-message">하고 싶은 말</label>
            <textarea id="guestbook-message" name="message" rows="4" required maxlength="500" placeholder="메시지를 남겨주세요"></textarea>
            <div class="guestbook-form-actions">
              <button type="submit" id="guestbook-submit" disabled>작성하기</button>
              <p id="guestbook-feedback" role="status"></p>
            </div>
          </form>
          <section class="guestbook-wall" aria-labelledby="guestbook-wall-title">
            <div class="guestbook-wall-header">
              <h2 id="guestbook-wall-title">남겨진 글</h2>
              <button type="button" id="guestbook-refresh" hidden>최신 글 확인</button>
            </div>
            <p id="guestbook-status" role="status">방명록을 불러오는 중입니다.</p>
            <ul id="guestbook-list" class="guestbook-list"></ul>
            <button type="button" id="guestbook-more" hidden>이전 글 더 보기</button>
          </section>
        </div>
      </div>
      <div class="guestbook-console-right" aria-hidden="true">
        <span class="guestbook-game-buttons"><i></i><i></i></span>
        <span class="guestbook-speaker"></span>
      </div>
    </div>
  </main>
`

const form = document.querySelector<HTMLFormElement>('#guestbook-form')!
const nameInput = document.querySelector<HTMLInputElement>('#guestbook-name')!
const messageInput = document.querySelector<HTMLTextAreaElement>('#guestbook-message')!
const submit = document.querySelector<HTMLButtonElement>('#guestbook-submit')!
const feedback = document.querySelector('#guestbook-feedback')!
const status = document.querySelector<HTMLElement>('#guestbook-status')!
const list = document.querySelector<HTMLUListElement>('#guestbook-list')!
const refresh = document.querySelector<HTMLButtonElement>('#guestbook-refresh')!
const more = document.querySelector<HTMLButtonElement>('#guestbook-more')!
const entries = new Map<string, Entry>()
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' })
const pageSize = 40
let oldest: Entry | undefined

function renderEntries(incoming: Entry[], animatedId?: string) {
  for (const entry of incoming) entries.set(entry.id, entry)
  const sorted = [...entries.values()].sort((a, b) =>
    b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
  )
  const cards = sorted.map(entry => {
    const card = document.createElement('li')
    card.className = 'guestbook-note'
    if (entry.id === animatedId) card.classList.add('guestbook-note-new')
    const message = document.createElement('p')
    message.textContent = entry.message
    const author = document.createElement('strong')
    author.textContent = entry.name
    const date = document.createElement('time')
    date.dateTime = entry.created_at
    date.textContent = dateFormat.format(new Date(entry.created_at))
    const footer = document.createElement('footer')
    footer.append(author, date)
    card.append(message, footer)
    return card
  })
  list.replaceChildren(...cards)
  status.textContent = entries.size ? '' : '첫 방명록을 남겨주세요.'
}

function startGuestbook() {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!url || !key?.startsWith('sb_publishable_')) {
    status.textContent = '방명록 연결을 준비 중입니다.'
    return
  }

  let client: ReturnType<typeof createClient<GuestbookDatabase>>
  try {
    client = createClient<GuestbookDatabase>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  } catch {
    status.textContent = '방명록 연결 설정을 확인해 주세요.'
    return
  }

  const table = 'guestbook_entries'
  const fields = 'id,name,message,created_at'
  let reading = false
  let refreshPending = false
  let hasLoaded = false

  async function loadEntries(before?: Entry) {
    if (reading) {
      if (!before) refreshPending = true
      return
    }
    reading = true
    refresh.disabled = more.disabled = true
    try {
      let query = client.from(table).select(fields)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .limit(pageSize + 1)
      if (before) {
        query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`)
      }
      const { data, error } = await query
      if (error) throw error
      const page = data.slice(0, pageSize)
      if (before || !hasLoaded) {
        oldest = data.length > pageSize ? page.at(-1) : undefined
        more.hidden = !oldest
      }
      hasLoaded = true
      renderEntries(page)
    } catch {
      status.textContent = '방명록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    } finally {
      reading = false
      refresh.disabled = more.disabled = false
      if (refreshPending) {
        refreshPending = false
        void loadEntries()
      }
    }
  }

  refresh.hidden = false
  submit.disabled = false
  refresh.addEventListener('click', () => void loadEntries())
  more.addEventListener('click', () => void loadEntries(oldest))
  form.addEventListener('submit', async event => {
    event.preventDefault()
    if (submit.disabled) return
    const name = nameInput.value.trim()
    const message = messageInput.value.trim()
    if (!name || !message) {
      feedback.textContent = '이름과 메시지를 모두 입력해 주세요.'
      const missingInput = name ? messageInput : nameInput
      missingInput.focus()
      return
    }

    submit.disabled = nameInput.readOnly = messageInput.readOnly = true
    submit.textContent = '저장 중…'
    feedback.textContent = ''
    try {
      const { data, error } = await client.from(table)
        .insert({ name, message }).select(fields).single()
      if (error) throw error
      renderEntries([data], data.id)
      form.reset()
      feedback.textContent = '방명록을 남겼습니다.'
    } catch {
      feedback.textContent = '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.'
    } finally {
      submit.disabled = nameInput.readOnly = messageInput.readOnly = false
      submit.textContent = '작성하기'
    }
  })

  const channel = client.channel('public-guestbook')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table }, ({ new: row }) => {
      const entry = row as Entry
      if (!entries.has(entry.id)) renderEntries([entry], entry.id)
    })
    .subscribe(state => {
      if (state === 'SUBSCRIBED') void loadEntries()
    })

  void loadEntries()
  // A refresh also catches up after a tab or network interruption.
  window.addEventListener('pageshow', event => {
    if (event.persisted) void loadEntries()
  })
  window.addEventListener('pagehide', event => {
    if (!event.persisted) void client.removeChannel(channel)
  })
}

startGuestbook()
