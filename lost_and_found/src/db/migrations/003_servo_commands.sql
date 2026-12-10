-- ═══════════════════════════════════════════════════════════════════════
--  003 — servo test + servo angles from the admin dashboard
-- ═══════════════════════════════════════════════════════════════════════
--
--  Two new commands for the ESP32:
--
--    servo_test     params { "on": true }                                → bolt out of the way / back
--    servo_angles   params { "lockedAngle": 10, "unlockedAngle": 110 }   → saved in the ESP32's flash
--
--  The angles are NOT stored here: the ESP32 owns them and reports them back.


alter table device_commands drop constraint device_commands_type_check;

alter table device_commands add constraint device_commands_type_check check (type in (
	'force_open',
	'servo_test',
	'servo_angles'
));

alter table device_commands add column params jsonb;
