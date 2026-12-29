-- PowerSync replicates these tables to phones for offline use (see powersync/sync-config.yaml).
-- The publication must be named "powersync". Add a table here when the app starts syncing it.
create publication powersync for table
  ids.allowed_value, ids.geographic_unit, ids.app_user, ids.user_role, ids.client, ids.app_role, ids.client_config,
  ids.time_period, ids.program, ids.site, ids.cohort,
  ids.person, ids.person_pii, ids.person_relationship, ids.enrollment, ids.enrollment_status_change;
