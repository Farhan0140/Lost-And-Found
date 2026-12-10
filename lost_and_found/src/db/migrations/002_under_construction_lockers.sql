-- ═══════════════════════════════════════════════════════════════════════
--  002 — only lockers 1 and 2 are functional
-- ═══════════════════════════════════════════════════════════════════════
--
--  The kiosk has four boxes but only slots 1 and 2 are built. The others stay in this
--  table (the website still draws all four) with the new status `under_construction`:
--
--    * never handed out for a deposit, never counted as free
--    * cannot be force-opened, and no admin button puts them back in service
--    * not sent to the ESP32 (/device/hello lists working lockers only)
--
--  When slot 3 or 4 is built, add a migration that puts it in service:
--
--      update lockers set status = 'available' where slot = 3;


alter table lockers drop constraint lockers_status_check;

alter table lockers add constraint lockers_status_check check (status in (
	'available',
	'reserved',
	'occupied',
	'needs_emptying',
	'open_unresolved',
	'maintenance',
	'under_construction'
));


-- ───────────────────────────────────────────────────────────────────────
--  Let go of anything still pointing at slots 3 and up
-- ───────────────────────────────────────────────────────────────────────

-- Codes for these lockers stop working.
update otps
set status = 'revoked'
where status = 'active'
  and locker_id in (select id from lockers where slot > 2);

-- Finders who were on their way: the report stays `awaiting_deposit`, and the next
-- code they ask for gets locker 1 or 2.
update reports
set locker_id = null
where status = 'awaiting_deposit'
  and locker_id in (select id from lockers where slot > 2);

update locker_sessions
set status = 'cancelled', finished_at = now(), result = 'locker_under_construction'
where status = 'open'
  and locker_id in (select id from lockers where slot > 2);


-- ───────────────────────────────────────────────────────────────────────
--  Take them out of service
-- ───────────────────────────────────────────────────────────────────────

-- A locker that really holds an item keeps its report, so admins can see what to take out.
update lockers l
set status = 'under_construction',
    current_report_id = (
        select r.id
        from reports r
        where r.id = l.current_report_id
          and r.status in ('stored', 'matched', 'awaiting_collection', 'unclaimed_expired')
    ),
    door_closed = null,
    item_present = null,
    servo_locked = null,
    door_opened_at = null,
    sensors_updated_at = null
where l.slot > 2;
