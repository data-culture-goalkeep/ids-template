-- Setup for the Visits & meetings, Feedback & complaints and Content & resources modules and the Leadership role.
-- Already applied to the Goalkeep WM project (demo client) on 2026-12-31 by direct SQL, not as a migration.
-- Run it on a new Supabase project after the migrations, setting v_client to the client's id. Safe to run twice.

-- 1. Shared dropdown choices (client_id null = every client).
insert into ids.allowed_value (client_id, list_name, value, label_en, label_hi, label_ta, label_as, sort_order, is_active, attributes, source_system) values
  (null, 'channel', 'whatsapp', 'WhatsApp', 'व्हाट्सऐप', 'வாட்ஸ்அப்', 'হোৱাটছএপ', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'channel', 'in_person', 'In person', 'आमने-सामने', 'நேரில்', 'সশৰীৰে', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'channel', 'lms', 'Learning app (LMS)', 'लर्निंग ऐप (LMS)', 'கற்றல் செயலி (LMS)', 'শিক্ষণ এপ (LMS)', 3, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'channel', 'email', 'Email', 'ईमेल', 'மின்னஞ்சல்', 'ইমেইল', 4, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'channel', 'sms', 'SMS', 'एसएमएस', 'குறுஞ்செய்தி', 'এছএমএছ', 5, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'channel', 'other', 'Other', 'अन्य', 'மற்றவை', 'অন্যান্য', 6, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'module', 'Module', 'मॉड्यूल', 'தொகுதி', 'মডিউল', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'video', 'Video', 'वीडियो', 'காணொளி', 'ভিডিঅ’', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'lesson', 'Lesson', 'पाठ', 'பாடம்', 'পাঠ', 3, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'worksheet', 'Worksheet', 'वर्कशीट', 'பயிற்சித்தாள்', 'কাৰ্যপত্ৰিকা', 4, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'template', 'Template', 'टेम्पलेट', 'வார்ப்புரு', 'টেমপ্লেট', 5, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'audio', 'Audio', 'ऑडियो', 'ஒலிப்பதிவு', 'অডিঅ’', 6, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'content_type', 'other', 'Other', 'अन्य', 'மற்றவை', 'অন্যান্য', 7, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_status', 'open', 'Open', 'खुला', 'திறந்தது', 'খোলা', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_status', 'in_progress', 'In progress', 'काम जारी', 'நடைபெறுகிறது', 'চলি আছে', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_status', 'resolved', 'Resolved', 'सुलझाया गया', 'தீர்க்கப்பட்டது', 'সমাধান হ’ল', 3, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_status', 'closed', 'Closed', 'बंद', 'மூடப்பட்டது', 'বন্ধ', 4, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_type', 'survey_response', 'Survey response', 'सर्वे जवाब', 'கணக்கெடுப்பு பதில்', 'সমীক্ষাৰ উত্তৰ', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_type', 'complaint', 'Complaint', 'शिकायत', 'புகார்', 'অভিযোগ', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'feedback_type', 'suggestion', 'Suggestion', 'सुझाव', 'பரிந்துரை', 'পৰামৰ্শ', 3, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'home_visit', 'Home visit', 'घर का दौरा', 'வீட்டு வருகை', 'ঘৰ ভ্ৰমণ', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'school_visit', 'School visit', 'स्कूल का दौरा', 'பள்ளி வருகை', 'বিদ্যালয় ভ্ৰমণ', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'centre_visit', 'Center visit', 'केंद्र का दौरा', 'மைய வருகை', 'কেন্দ্ৰ ভ্ৰমণ', 3, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'field_visit', 'Field visit', 'फ़ील्ड दौरा', 'களப் பயணம்', 'ক্ষেত্ৰ ভ্ৰমণ', 4, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'monitoring_visit', 'Monitoring visit', 'निगरानी दौरा', 'கண்காணிப்பு வருகை', 'নিৰীক্ষণ ভ্ৰমণ', 5, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'coaching_visit', 'Coaching visit', 'कोचिंग दौरा', 'பயிற்சி வருகை', 'প্ৰশিক্ষণ ভ্ৰমণ', 6, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'meeting', 'Meeting', 'बैठक', 'கூட்டம்', 'সভা', 7, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'counselling', 'Counseling', 'परामर्श', 'ஆலோசனை', 'পৰামৰ্শদান', 8, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'helpline_call', 'Helpline call', 'हेल्पलाइन कॉल', 'உதவி எண் அழைப்பு', 'হেল্পলাইন কল', 9, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'message_thread', 'Messages', 'संदेश', 'செய்திகள்', 'বাৰ্তা', 10, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'focus_group', 'Focus group', 'फ़ोकस ग्रुप', 'கவனக் குழு', 'ফোকাছ গোট', 11, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'interaction_type', 'review_meeting', 'Review meeting', 'समीक्षा बैठक', 'மதிப்பாய்வுக் கூட்டம்', 'পৰ্যালোচনা সভা', 12, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'module', 'visits', 'Visits & meetings', 'दौरे और बैठकें', 'வருகைகள் & கூட்டங்கள்', 'ভ্ৰমণ আৰু সভা', 11, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'module', 'feedback', 'Feedback & complaints', 'फ़ीडबैक और शिकायतें', 'கருத்து & புகார்கள்', 'মতামত আৰু অভিযোগ', 12, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'module', 'content', 'Content & resources', 'सामग्री और संसाधन', 'உள்ளடக்கம் & வளங்கள்', 'সমল আৰু সম্পদ', 13, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'priority', 'low', 'Low', 'कम', 'குறைவு', 'কম', 1, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'priority', 'medium', 'Medium', 'मध्यम', 'நடுத்தரம்', 'মধ্যম', 2, true, '{"translation_review": true}'::jsonb, 'system'),
  (null, 'priority', 'high', 'High', 'ज़्यादा', 'அதிகம்', 'বেছি', 3, true, '{"translation_review": true}'::jsonb, 'system')
on conflict do nothing;

-- 2. Leadership role and module access for one client.
do $$
declare v_client uuid := '2b683a26-59f3-4c47-b702-4470dbfce416';  -- change for another client
begin
  insert into ids.app_role (client_id, name, description, attributes, source_system) select v_client, 'leadership', 'Leadership: sees every module to review progress; does not enter data', '{}'::jsonb, 'system'
    where not exists (select 1 from ids.app_role where client_id = v_client and name = 'leadership');
  insert into ids.role_module_access (client_id, role_id, module, access, can_see_personal_data)
  select v_client, r.id, x.module, x.access, x.pii from (values
    ('admin', 'content', 'editable', true),
    ('admin', 'feedback', 'editable', true),
    ('admin', 'visits', 'editable', true),
    ('field_staff', 'content', 'read_only', true),
    ('field_staff', 'feedback', 'editable', true),
    ('field_staff', 'visits', 'editable', true),
    ('funder_viewer', 'content', 'hidden', false),
    ('funder_viewer', 'feedback', 'hidden', false),
    ('funder_viewer', 'visits', 'hidden', false),
    ('leadership', 'admin', 'hidden', true),
    ('leadership', 'case', 'read_only', true),
    ('leadership', 'content', 'read_only', true),
    ('leadership', 'core', 'read_only', true),
    ('leadership', 'delivery', 'read_only', true),
    ('leadership', 'education', 'read_only', true),
    ('leadership', 'feedback', 'read_only', true),
    ('leadership', 'finance', 'read_only', true),
    ('leadership', 'inventory', 'read_only', true),
    ('leadership', 'livelihood', 'read_only', true),
    ('leadership', 'mel_framework', 'read_only', true),
    ('leadership', 'staff', 'read_only', true),
    ('leadership', 'visits', 'read_only', true),
    ('program_manager', 'content', 'editable', true),
    ('program_manager', 'feedback', 'editable', true),
    ('program_manager', 'visits', 'editable', true)
  ) as x(role, module, access, pii) join ids.app_role r on r.client_id = v_client and r.name = x.role
  where not exists (select 1 from ids.role_module_access m where m.role_id = r.id and m.module = x.module);
end $$;

-- 3. Turn the modules on for the client in Admin > Modules (client_config 'modules.enabled').
