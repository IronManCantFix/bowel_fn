import React from 'react'
import { formatEventTime, formatNoteText, isNoteBad } from '../state/format'
import type { EventItem, NoteItem, RouteView } from '../types/bowel'

interface EventLinesProps {
  notes: NoteItem[]
  events: EventItem[]
  routes: RouteView[]
  noteLimit?: number
  eventLimit?: number
}

/** The recent-event and live-connection lines, newest first. */
export const EventLines: React.FC<EventLinesProps> = ({
  notes,
  events,
  routes,
  noteLimit,
  eventLimit,
}) => {
  const routeName = (id: string) => routes.find((r) => r.id === id)?.name || id
  const shownNotes = noteLimit == null ? notes : notes.slice(0, noteLimit)
  const shownEvents = eventLimit == null ? events : events.slice(0, eventLimit)

  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {shownNotes.map((n, i) => {
        const at = formatEventTime(n.time)
        return (
          <div key={`n-${i}`} className="event-line">
            {at && (
              <time className="event-time" dateTime={n.time}>
                {at}
              </time>
            )}
            <span className={isNoteBad(n) ? 'badge error' : 'badge'}>{n.kind || '事件'}</span>
            <span>{formatNoteText(n, routeName)}</span>
          </div>
        )
      })}
      {shownEvents.map((ev, i) => {
        const at = formatEventTime(ev.time)
        return (
          <div key={`e-${i}`} className="event-line">
            {at && (
              <time className="event-time" dateTime={ev.time}>
                {at}
              </time>
            )}
            <span className={ev.failed ? 'badge error' : 'badge good'}>
              {ev.failed ? '失败' : ev.route || '连接'}
            </span>
            <span className="mono" style={{ fontSize: 12 }}>
              {ev.text}
            </span>
            {ev.node && (
              <span className="muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
                {ev.node}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
