-- Cases & follow-ups and Indicators & targets modules (Dec 2026).
-- 1. One reported value per indicator, period and place, so a repeated save (or an offline retry) updates rather than duplicates.
-- 2. Lookup indexes for the screens.
-- 3. Two choice lists the Cases screens need: case_type and case_resolution (Hindi, Tamil, Assamese flagged for review).
-- 4. Offline sync: adds the modules' tables to the PowerSync publication.

alter table ids.indicator_value
  add constraint indicator_value_one_per_place_key unique nulls not distinct (indicator_id, time_period_id, site_id, cohort_id, geographic_unit_id);
create index if not exists indicator_value_period_idx on ids.indicator_value (time_period_id);
create index if not exists target_indicator_idx on ids.target (indicator_id);
create index if not exists case_person_idx on ids."case" (person_id);
create index if not exists follow_up_case_idx on ids.follow_up (case_id);

insert into ids.allowed_value (client_id, list_name, value, label_en, label_hi, label_ta, label_as, sort_order, is_active, attributes, source_system, created_by)
select null, l, v, en, hi, ta, as_, so, true, '{"translation_review": true}', 'system',
  (select id from ids.app_user where display_name = 'System' order by created_at limit 1)
from (values
  ('case_type', 'attendance', 'Irregular attendance', 'अनियमित उपस्थिति', 'ஒழுங்கற்ற வருகை', 'অনিয়মীয়া উপস্থিতি', 1),
  ('case_type', 'learning', 'Falling behind in learning', 'पढ़ाई में पीछे', 'கற்றலில் பின்தங்குதல்', 'পঢ়াত পিছ পৰা', 2),
  ('case_type', 'wellbeing', 'Wellbeing or safety concern', 'स्वास्थ्य या सुरक्षा की चिंता', 'நலன் அல்லது பாதுகாப்புக் கவலை', 'সুস্থতা বা সুৰক্ষাৰ চিন্তা', 3),
  ('case_type', 'family', 'Family circumstances', 'पारिवारिक परिस्थितियाँ', 'குடும்பச் சூழல்', 'পাৰিবাৰিক পৰিস্থিতি', 4),
  ('case_type', 'dropout_risk', 'At risk of dropping out', 'पढ़ाई छोड़ने का खतरा', 'பள்ளியை விட்டு நிற்கும் அபாயம்', 'পঢ়া এৰাৰ আশংকা', 5),
  ('case_resolution', 'resolved', 'Resolved', 'हल हो गया', 'தீர்க்கப்பட்டது', 'সমাধান হ’ল', 1),
  ('case_resolution', 'referred', 'Referred to another service', 'दूसरी सेवा को भेजा गया', 'வேறு சேவைக்குப் பரிந்துரைக்கப்பட்டது', 'আন সেৱালৈ পঠোৱা হ’ল', 2),
  ('case_resolution', 'moved_away', 'Moved away', 'कहीं और चले गए', 'வேறு இடத்துக்குச் சென்றனர்', 'আন ঠাইলৈ গ’ল', 3),
  ('case_resolution', 'dropped_out', 'Dropped out', 'पढ़ाई छोड़ दी', 'பள்ளியை விட்டு நின்றனர்', 'পঢ়া এৰি দিলে', 4),
  ('case_resolution', 'no_longer_needed', 'No longer needed', 'अब ज़रूरत नहीं', 'இனி தேவையில்லை', 'আৰু প্ৰয়োজন নাই', 5)
) x(l, v, en, hi, ta, as_, so)
on conflict do nothing;

do $$
declare t text;
begin
  foreach t in array array['case', 'follow_up', 'outcome', 'indicator', 'indicator_value', 'target'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'powersync' and schemaname = 'ids' and tablename = t) then
      execute format('alter publication powersync add table ids.%I', t);
    end if;
  end loop;
end $$;
