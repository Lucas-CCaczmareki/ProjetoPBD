SELECT event_object_table,
       trigger_name,
       event_manipulation,
       action_timing,
       action_statement
FROM information_schema.triggers
ORDER BY event_object_table, trigger_name;