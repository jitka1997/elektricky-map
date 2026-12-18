'use client'

import React from 'react'

// Asks before logging a city that repeats the entry right before or after it
// (see repeatAt): allowed, e.g. to change how you travel, but usually a slip.
const RepeatConfirm: React.FC<{
  city: string | null
  note: string | null
  action: string
  onCancel: () => void
  onConfirm: () => void
}> = ({ city, note, action, onCancel, onConfirm }) => (
  // Above the map and other pop-ups (an edit window can open this).
  <div className={`modal z-[2100] ${note ? 'modal-open' : ''}`}>
    <div className="modal-box">
      <h3 className="text-lg font-bold">Log {city} again?</h3>
      <p className="py-4">{note}</p>
      <div className="modal-action">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={onConfirm}>
          {action}
        </button>
      </div>
    </div>
    <button
      type="button"
      className="modal-backdrop"
      aria-label="Close"
      onClick={onCancel}
    />
  </div>
)

export default RepeatConfirm
