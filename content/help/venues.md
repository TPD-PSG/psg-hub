---
title: Venues
summary: The venue directory: adding and importing venues, tech specs, venue contacts and documents
section: Productions
order: 15
paths: /venues
---
## The venue directory

Open **Venues** from the main menu. The directory holds every venue PSG works in, with its details, tech spec, contacts and documents. The count at the top shows how many venues there are.

Search by name, city or address, or pick a type from **All types** (theatre, arena, outdoor, club, conference, hotel or other). Venues with a tech spec on file show a **Tech spec** badge.

The directory is shared. Tour stops and a production's venue are picked from it, so keep one entry per venue. See [Tour stops and advancing](/help/tour-stops-and-advancing).

## Adding a venue

1. Click **+ Add Venue**.
2. Enter the **Name** and pick a **Type**.
3. Add the **Address**, **City**, **Postcode**, **Phone**, **Email**, **Website**, **Capacity** and any **Notes**.
4. Click **Add Venue**.

## Importing from a tech spec

If you have the venue's technical specification, let the Hub do the typing.

1. Click **⬆ Import PDF / Word**, or drop one or more files onto it.
2. The Hub uploads the file and reads it. The button shows **Analysing with AI…**.
3. The new venue opens on its **Stage** tab with the details filled in.

If a venue with the same name is already in the directory, you are asked what to do: **Update existing venue**, **Create new venue** or **Cancel**. When you import several files, a summary shows how many worked.

## A venue's details

Click a venue to open it. The tabs are **Info**, **Stage**, **Rigging**, **LX**, **Sound**, **Facilities**, **H&S** and **Documents**.

### Info

- **Venue Details:** address, phone, email, website and capacity.
- **Technical Specification Document:** drop a tech spec PDF here, or click to upload one. The Hub reads it and fills in the Stage, Rigging, LX, Sound, Facilities and H&S tabs. Use **Download** to get the file back, or **Re-import** to load a newer version.
- **Contacts:** click **+ Add** to add someone at the venue, such as the technical manager, with their **Role**, **Phone**, **Email** and **Notes**. These stay with the venue for every show.
- **Drop-off details (from Night Run):** loading address, access times, vehicle limits, dock and parking. These come from the Night Run haulage app and cannot be changed here.

### Documents

Drag files onto the **Documents** tab, or click to upload. Any file type works: ground plans, section drawings, rigging plots or photos.

### Documents from OneDrive

A venue can be linked to its folder in the SharePoint venue library. Its files are then copied onto the **Documents** tab, with the subfolder they came from, and kept up to date every 30 minutes. OneDrive stays the master: to add, change or remove one of these files, do it in OneDrive. They have no ✕ in the Hub, and **OneDrive** opens the file there.

- **Linking a venue:** on the **Documents** tab, the **OneDrive folder** box suggests a folder with the same name. Click **Link this folder**, or **Pick another** to search the library.
- **Linking many at once:** click **OneDrive folders** at the top of Venues. It lists each venue's suggested folder: **Confirm** one at a time, or **Confirm all same-name matches**. Venues it can't match are linked from their own Documents tab.
- **Sync all now** at the top of Venues brings every linked venue up to date straight away. **Sync now** on a venue's Documents tab does just that venue. **Open folder** opens it in SharePoint. **Unlink** removes the copied files from the Hub (files you uploaded stay).
- The Documents tab lists the **Tech spec** first, then **Ground plans and sections**, then **Other documents** grouped by type.
- Each copied file is given a type from its name and subfolder: Tech spec, Ground plan, Section, Load ratings, Hanging plot / flying, Lighting, Sound, Front of house / seating plan, Dressing rooms, Get-in photo, Venue safety rules, Forms to fill in, Welcome pack, Staff contacts, Parking and maps, Crew rates / house agreement, or Other. Change it with the type box beside the file; a type you pick is kept.
- **AI fills in the venue from its files.** Each file copied from OneDrive is read by AI when it's new or changed (PDF, Word, spreadsheets and photos), and the details it states go into the venue's cells: get-in, stage, flying, backstage, safety, the front address and contacts, plus the tech spec. The newest file wins, even over a value someone typed. A file only changes what it actually says: anything it doesn't mention is left as it is, and nothing is guessed. A value filled from a file has a faint page mark after it: hover to see which file, click to open it. Typing over the value removes the mark. Under each file you'll see what it filled (e.g. "AI read: 12 cells, 1 contact"), or why it couldn't be read. Drawings in DWG, old .doc files and videos aren't read.
- Files over 25 MB aren't copied: open them in OneDrive. Folders starting "OLD", "Archive" or "_", and "DO NOT USE" folders, are left out.

## Logo and get-in notes

- **Logo:** click the box beside a venue's name to add its logo (PNG, JPEG or WebP, under 1 MB). It appears on the venue and at the top of each venue pack for a tour stop there. Click it again to change it, or **Remove**.
- **Get-in notes:** on the **Get-in** tab, add what we learnt getting in there ("Dock opens 8am; 7.5t max on the street"). Each note shows who wrote it and when. They're flagged on every tour going to that venue (the venue fit check's known problems) and listed in its venue packs. Whoever added a note, or an admin, can remove it.

## Editing and deleting

Use **Edit** to change a venue's details. Click **Delete**, then **Yes, delete** to remove it. If Night Run uses the venue for haulage, you are warned first.
