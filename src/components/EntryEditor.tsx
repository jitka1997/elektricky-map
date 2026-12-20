'use client'

import { useState } from 'react'

import CitySearch from '@/components/CitySearch'
import RepeatConfirm from '@/components/RepeatConfirm'
import SpotPicker from '@/components/SpotPicker'
import SpotPin from '@/components/SpotPin'
import TravelModePicker from '@/components/TravelModePicker'
import { useAuth } from '@/lib/AuthContext'
import { toDate, toDateTimeLocal } from '@/lib/dates'
import {
  deleteLocationFromFirestore,
  LocationEntry,
  updateLocationInFirestore,
  writeLocationToFirestore,
} from '@/lib/firebase'
import { useLocations } from '@/lib/LocationContext'
import { repeatAt, repeatNote, sameCity } from '@/lib/locations'
import { placeFields } from '@/lib/places'
import { notifyNewEntry } from '@/lib/push'
import {
  cleanSpotName,
  pinOfSpot,
  sameSpotName,
  type Spot,
  spotsIn,
} from '@/lib/spot'
import { showToast } from '@/lib/toast'
import { DEFAULT_TRAVEL_MODE, TravelMode } from '@/lib/travel'
import { CityOption, kmBetween, NEARBY_RADIUS_KM } from '@/lib/utils'

/**
 * Adding, editing and deleting your own entries, for the pages that list
 * them (History and Plans): the three windows, and the functions that open
 * them. Render `dialogs` once on the page.
 */
export const useEntryEditor = () => {
  const { user } = useAuth()
  const { locationData } = useLocations()
  const userId = user?.uid ?? ''
  // Location id awaiting delete confirmation (drives the modal), and whether
  // the delete request is in flight.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  // Location being edited (drives the edit modal), the newly picked city, and
  // whether the save request is in flight.
  const [editingLocation, setEditingLocation] = useState<LocationEntry | null>(
    null
  )
  const [editCity, setEditCity] = useState<CityOption | null>(null)
  const [editMode, setEditMode] = useState<TravelMode>(DEFAULT_TRAVEL_MODE)
  const [editDateTime, setEditDateTime] = useState('')
  // The spot's name, as typed ("Where in Beaconsfield?").
  const [editSpotName, setEditSpotName] = useState('')
  // Whether the entry's exact spot stays (it can be removed when editing),
  // and a new one chosen on the map (see SpotPin).
  const [editKeepSpot, setEditKeepSpot] = useState(true)
  const [editPin, setEditPin] = useState<Spot | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  // Manual add-entry modal: whether it's open, the picked city, the chosen
  // date/time (datetime-local string), and whether the save is in flight.
  const [addOpen, setAddOpen] = useState(false)
  const [addCity, setAddCity] = useState<CityOption | null>(null)
  const [addDateTime, setAddDateTime] = useState('')
  const [addMode, setAddMode] = useState<TravelMode>(DEFAULT_TRAVEL_MODE)
  const [addSpotName, setAddSpotName] = useState('')
  // The exact spot chosen on the map, if any.
  const [addPin, setAddPin] = useState<Spot | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  // The "Log Prague again?" pop-up, for the add or the edit window.
  const [confirmRepeat, setConfirmRepeat] = useState<'add' | 'edit' | null>(
    null
  )

  // The spots' names as they'd be saved, and whether the edit changes it.
  const addName = cleanSpotName(addSpotName)
  const editName = cleanSpotName(editSpotName)
  const editNameChanged =
    !!editingLocation && editName !== cleanSpotName(editingLocation.spotName)

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setIsDeleting(true)
    try {
      await deleteLocationFromFirestore({
        userId: userId,
        locationId: pendingDelete,
      })
      setPendingDelete(null)
      showToast('Entry deleted')
    } catch {
      showToast('That could not be deleted. Please try again.', {
        kind: 'error',
      })
    } finally {
      setIsDeleting(false)
    }
  }

  // `when`: the time the window starts with (now, unless given).
  const openAdd = (when = new Date()) => {
    setAddCity(null)
    setAddDateTime(toDateTimeLocal(when))
    setAddMode(DEFAULT_TRAVEL_MODE)
    setAddSpotName('')
    setAddPin(null)
    setAddOpen(true)
  }

  const closeAdd = () => {
    setAddOpen(false)
    setAddCity(null)
    setAddDateTime('')
  }

  // `spot`: the entry's exact spot, if any (chosen on the map, or where its
  // named spot was pinned before).
  const saveAdd = async (spot: Spot | null) => {
    if (!addCity || !addDateTime) return
    const when = new Date(addDateTime)
    if (isNaN(when.getTime())) return

    setIsAdding(true)
    const spotName = cleanSpotName(addSpotName)
    // A spot with a name needs a pin (the Add button waits for it).
    if (spotName && !spot) return
    const base = {
      userId: userId,
      city: addCity.city,
      country: addCity.country,
      latitude: addCity.latitude,
      longitude: addCity.longitude,
      travelMode: addMode,
      ...placeFields(addCity),
      ...(spotName && { spotName }),
      ...(spot && { spot }),
    }
    try {
      // Firestore converts a JS Date to a Timestamp on write.
      const id = await writeLocationToFirestore({
        userId: userId,
        locationData: { ...base, createdAt: when },
      })
      // Električky in that city hear about it if it's for now or planned.
      notifyNewEntry(id)
      closeAdd()
      showToast(
        when.getTime() > Date.now()
          ? `Plan for ${base.city} added`
          : `${spotName || base.city} added`
      )
    } catch {
      showToast('That could not be added. Please try again.', {
        kind: 'error',
      })
    } finally {
      setIsAdding(false)
    }
  }

  const openEdit = (location: LocationEntry) => {
    setEditingLocation(location)
    setEditCity({
      city: location.city,
      country: location.country,
      latitude: location.latitude,
      longitude: location.longitude,
      placeId: location.placeId,
      countryCode: location.countryCode,
    })
    setEditMode(location.travelMode ?? DEFAULT_TRAVEL_MODE)
    setEditDateTime(toDateTimeLocal(toDate(location.createdAt)))
    setEditSpotName(location.spotName ?? '')
    setEditKeepSpot(true)
    setEditPin(null)
  }

  const closeEdit = () => {
    setEditingLocation(null)
    setEditCity(null)
    setEditDateTime('')
  }

  const myLocations =
    locationData.find((u) => u.userId === userId)?.locations ?? []

  // Edit: the time only counts as changed if the picker value differs from the
  // original (minute precision), so an untouched time keeps its exact seconds.
  const editTimeChanged = !!(
    editingLocation &&
    editDateTime &&
    editDateTime !== toDateTimeLocal(toDate(editingLocation.createdAt))
  )
  const editTime = editTimeChanged
    ? new Date(editDateTime).getTime()
    : editingLocation
      ? toDate(editingLocation.createdAt).getTime()
      : NaN

  // The exact spot stays unless it's removed, or the city changes to one far
  // from it. (While a new city is being typed, nothing is decided yet.)
  const editSpot = editingLocation?.spot
  const editSpotFits =
    !editSpot ||
    !editCity ||
    kmBetween(
      editSpot.latitude,
      editSpot.longitude,
      editCity.latitude,
      editCity.longitude
    ) <= NEARBY_RADIUS_KM
  // A spot with a name always has a pin, so its pin can't be switched off:
  // it's the one chosen on the map now, else the entry's own, else where
  // that named spot was pinned in other entries. Without any, one has to be
  // chosen before saving (`editNeedsPin`).
  const editSpotRemoved =
    !!editSpot && !(editSpotFits && (editKeepSpot || !!editName))
  const editSavedPin =
    editingLocation && editCity && !editPin && (!editSpot || editSpotRemoved)
      ? pinOfSpot(
          myLocations.filter((l) => l.id !== editingLocation.id),
          editCity,
          editName
        )
      : undefined
  const editNewPin = editPin ?? editSavedPin ?? null
  const editNeedsPin =
    !!editName && !editNewPin && (!editSpot || editSpotRemoved)

  // The same for the add window.
  const addSavedPin = addCity
    ? pinOfSpot(myLocations, addCity, addName)
    : undefined
  const addFinalPin = addPin ?? addSavedPin ?? null
  const addNeedsPin = !!addName && !addFinalPin

  // Whether the picked city, spot name, travel mode, time or exact spot
  // differs from the original.
  const editChanged = !!(
    editCity &&
    editingLocation &&
    (editCity.city !== editingLocation.city ||
      editCity.country !== editingLocation.country ||
      editMode !== (editingLocation.travelMode ?? DEFAULT_TRAVEL_MODE) ||
      editNameChanged ||
      editTimeChanged ||
      editNewPin ||
      editSpotRemoved)
  )

  // A warning (and a question before saving) when the picked city and spot
  // match the entry right before or after the (possibly new) time. Not when
  // only the travel mode or exact spot changes: then any repeat was there
  // already.
  const editRepeat =
    editingLocation &&
    (editTimeChanged ||
      !sameCity(editCity, editingLocation) ||
      !sameSpotName(editName, editingLocation.spotName))
      ? repeatAt(myLocations, editCity, editTime, editingLocation.id, editName)
      : null
  const editLabel = editName || editCity?.city || ''
  const editWarning = editRepeat
    ? repeatNote(editLabel, editRepeat, !!editName)
    : null

  // The same for the add window.
  const addRepeat = repeatAt(
    myLocations,
    addCity,
    addDateTime ? new Date(addDateTime).getTime() : NaN,
    undefined,
    addName
  )
  const addLabel = addName || addCity?.city || ''
  const addWarning = addRepeat
    ? repeatNote(addLabel, addRepeat, !!addName)
    : null

  const saveEdit = async () => {
    if (!editingLocation?.id || !editCity || !editChanged) return
    setIsSaving(true)
    const changes = {
      city: editCity.city,
      country: editCity.country,
      latitude: editCity.latitude,
      longitude: editCity.longitude,
      travelMode: editMode,
      ...placeFields(editCity),
      ...(editNameChanged && { spotName: editName || null }),
      ...(editTimeChanged ? { createdAt: new Date(editDateTime) } : {}),
      ...(editNewPin
        ? { spot: editNewPin }
        : editSpotRemoved && { spot: null }),
    }
    try {
      await updateLocationInFirestore({
        userId: userId,
        locationId: editingLocation.id,
        locationData: changes,
      })
      closeEdit()
      showToast('Changes saved')
    } catch {
      showToast('Your changes could not be saved. Please try again.', {
        kind: 'error',
      })
    } finally {
      setIsSaving(false)
    }
  }

  const dialogs = (
    <>
      {/* Delete confirmation modal */}
      <div className={`modal ${pendingDelete ? 'modal-open' : ''}`}>
        <div className="modal-box">
          <h3 className="text-lg font-bold">Delete location?</h3>
          <p className="py-4">This action cannot be undone.</p>
          <div className="modal-action">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setPendingDelete(null)}
              disabled={isDeleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-error"
              onClick={confirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="modal-backdrop"
          aria-label="Close"
          onClick={() => !isDeleting && setPendingDelete(null)}
        />
      </div>

      {/* Edit entry modal */}
      <div className={`modal ${editingLocation ? 'modal-open' : ''}`}>
        <div className="modal-box overflow-visible">
          <h3 className="mb-4 text-lg font-bold">Edit entry</h3>
          {editingLocation && (
            <div className="flex flex-col gap-3">
              <CitySearch
                key={editingLocation.id}
                value={editCity}
                onSelect={(city) => {
                  setEditCity(city)
                  // A spot chosen on the map belongs to the city it was
                  // chosen in.
                  setEditPin(null)
                }}
                onSelectSpot={(city, spot) => {
                  setEditCity(city)
                  setEditSpotName(spot)
                  setEditPin(null)
                }}
              />
              {editCity && (
                <SpotPicker
                  key={`spot-${editingLocation.id}`}
                  value={editSpotName}
                  onChange={setEditSpotName}
                  spots={spotsIn(myLocations, editCity)}
                />
              )}
              {editingLocation.spot && !editPin && !editName && (
                <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="toggle toggle-sm"
                    checked={!editSpotRemoved}
                    disabled={!editSpotFits}
                    onChange={(e) => setEditKeepSpot(e.target.checked)}
                  />
                  <span>
                    Show my exact spot on the map
                    {!editSpotFits && (
                      <span className="opacity-60">
                        {' '}
                        · removed, it&apos;s far from this city
                      </span>
                    )}
                  </span>
                </label>
              )}
              {editCity && (
                <SpotPin
                  city={editCity}
                  pin={editPin}
                  onChange={setEditPin}
                  start={editSavedPin ?? (editSpotFits ? editSpot : null)}
                  hasPin={!!editNewPin || (!!editSpot && !editSpotRemoved)}
                  status={
                    !editName || editNeedsPin
                      ? undefined
                      : editSavedPin
                        ? `📍 ${editName} is pinned where you put it before`
                        : `📍 ${editName} has its pin`
                  }
                  name={editName}
                  required={editNeedsPin}
                />
              )}
              <label className="form-control w-full">
                <span className="label-text mb-1 text-sm">Date &amp; time</span>
                <input
                  type="datetime-local"
                  value={editDateTime}
                  onChange={(e) => setEditDateTime(e.target.value)}
                  className="input input-bordered text-base-content w-full"
                />
              </label>
              <TravelModePicker value={editMode} onChange={setEditMode} />
            </div>
          )}
          {editWarning && (
            <div className="text-base-content/70 mt-2 text-sm">
              {editWarning}
            </div>
          )}
          <div className="modal-action">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={closeEdit}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                editWarning ? setConfirmRepeat('edit') : saveEdit()
              }
              disabled={isSaving || !editChanged || editNeedsPin}
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="modal-backdrop"
          aria-label="Close"
          onClick={() => !isSaving && closeEdit()}
        />
      </div>

      {/* Manual add-entry modal */}
      <div className={`modal ${addOpen ? 'modal-open' : ''}`}>
        <div className="modal-box overflow-visible">
          <h3 className="mb-4 text-lg font-bold">Add location</h3>
          {addOpen && (
            <div className="flex flex-col gap-3">
              <CitySearch
                value={addCity}
                onSelect={(city) => {
                  setAddCity(city)
                  // A spot belongs to its city.
                  setAddSpotName('')
                  setAddPin(null)
                }}
                onSelectSpot={(city, spot) => {
                  setAddCity(city)
                  setAddSpotName(spot)
                  setAddPin(null)
                }}
              />
              {addCity && (
                <SpotPicker
                  value={addSpotName}
                  onChange={setAddSpotName}
                  spots={spotsIn(myLocations, addCity)}
                />
              )}
              {addCity && (
                <SpotPin
                  city={addCity}
                  pin={addPin}
                  onChange={setAddPin}
                  start={addSavedPin}
                  hasPin={!!addSavedPin}
                  status={
                    addName && addSavedPin
                      ? `📍 ${addName} is pinned where you put it before`
                      : undefined
                  }
                  name={addName}
                  required={addNeedsPin}
                />
              )}
              <label className="form-control w-full">
                <span className="label-text mb-1 text-sm">Date &amp; time</span>
                <input
                  type="datetime-local"
                  value={addDateTime}
                  onChange={(e) => setAddDateTime(e.target.value)}
                  className="input input-bordered text-base-content w-full"
                />
              </label>
              <TravelModePicker value={addMode} onChange={setAddMode} />
            </div>
          )}
          {addWarning && (
            <div className="text-base-content/70 mt-2 text-sm">
              {addWarning}
            </div>
          )}
          <div className="modal-action">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={closeAdd}
              disabled={isAdding}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                addWarning ? setConfirmRepeat('add') : saveAdd(addFinalPin)
              }
              disabled={isAdding || !addCity || !addDateTime || addNeedsPin}
            >
              {isAdding ? 'Adding...' : 'Add'}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="modal-backdrop"
          aria-label="Close"
          onClick={() => !isAdding && closeAdd()}
        />
      </div>

      <RepeatConfirm
        city={(confirmRepeat === 'edit' ? editLabel : addLabel) || null}
        note={
          confirmRepeat === 'edit'
            ? editWarning
            : confirmRepeat === 'add'
              ? addWarning
              : null
        }
        action={confirmRepeat === 'edit' ? 'Save anyway' : 'Add anyway'}
        onCancel={() => setConfirmRepeat(null)}
        onConfirm={() => {
          setConfirmRepeat(null)
          if (confirmRepeat === 'edit') saveEdit()
          else saveAdd(addFinalPin)
        }}
      />
    </>
  )

  return { openAdd, openEdit, askDelete: setPendingDelete, dialogs }
}
