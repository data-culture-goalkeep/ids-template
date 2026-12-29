-- seed: one synthetic demo client (all names and numbers are invented)
do $s$
declare
  cid uuid := gen_random_uuid(); sys uuid := gen_random_uuid(); me uuid := gen_random_uuid();
  r_admin uuid := gen_random_uuid(); prog uuid := gen_random_uuid();
  st uuid := gen_random_uuid(); di uuid := gen_random_uuid();
  fy25 uuid := gen_random_uuid(); fy26 uuid := gen_random_uuid(); ay25 uuid := gen_random_uuid(); ay26 uuid := gen_random_uuid();
  lst text; v text; i int; j int; n int := 0; g int; s record; pid uuid; gid uuid; eid uuid; fem boolean; mom boolean; sur text; ed date; pe date; dropped boolean; byr int;
  fnf text[] := '{Aarohi,Ananya,Asmita,Bhakti,Gauri,Isha,Janhavi,Kavya,Mansi,Mrunal,Neha,Pooja,Pranjal,Rutuja,Sakshi,Sanika,Shravani,Tanvi,Vaishnavi,Komal,Priya,Sneha,Rani}';
  fnm text[] := '{Aditya,Akash,Atharva,Chinmay,Ganesh,Harsh,Kartik,Mayur,Omkar,Pranav,Rahul,Rohan,Sahil,Sanket,Shubham,Siddharth,Soham,Tejas,Vedant,Yash,Aryan,Nikhil,Vishal}';
  sn text[] := '{Patil,Jadhav,Shinde,Pawar,Kale,More,Gaikwad,Chavan,Deshmukh,Kulkarni,Bhosale,Salunkhe,Mane,Kamble,Waghmare,Sawant,Thorat,Kadam,Lokhande,Gavade}';
  hi text[];
begin
  perform setseed(0.2026);
  set constraints all deferred;
  insert into ids.client (id,name,labels,created_by,last_updated_by,source_system) values (cid,'Demo Foundation (synthetic data)','{}',sys,sys,'system');
  insert into ids.app_user (id,client_id,display_name,status,email,created_by,last_updated_by,source_system) values
    (sys,cid,'System','active',null,sys,sys,'system'), (me,cid,'Swapneel','active','swapneel@goalkeep.net',sys,sys,'system');
  insert into ids.app_role (id,client_id,name,description,created_by,last_updated_by,source_system) values
    (r_admin,cid,'admin','Client admin: users, roles and setup',sys,sys,'system'),
    (gen_random_uuid(),cid,'program_manager','Runs the program; sees and edits all records',sys,sys,'system'),
    (gen_random_uuid(),cid,'field_staff','Enters data for their sites',sys,sys,'system'),
    (gen_random_uuid(),cid,'funder_viewer','Funder: aggregate dashboard only, no person-level data',sys,sys,'system');
  insert into ids.role_module_access (client_id,role_id,module,access,can_see_personal_data,created_by,last_updated_by,source_system)
  select cid, r.id, m,
    case r.name when 'funder_viewer' then case when m in ('core','delivery','case') then 'hidden' else 'read_only' end
                when 'field_staff' then case when m in ('core','delivery','education') then 'editable' else 'read_only' end
                else 'editable' end,
    r.name <> 'funder_viewer', sys, sys, 'system'
  from ids.app_role r, unnest('{core,mel_framework,delivery,case,education,finance,inventory}'::text[]) m where r.client_id=cid;
  insert into ids.user_role (client_id,app_user_id,role_id,created_by,last_updated_by,source_system) values (cid,me,r_admin,sys,sys,'system');
  insert into ids.client_config (client_id,setting_key,setting_value,created_by,last_updated_by,source_system) values
    (cid,'modules.enabled','["core","mel_framework","delivery","education"]',sys,sys,'system'),
    (cid,'sync.window','{"period_type":"financial_year","periods":1}',sys,sys,'system'),
    (cid,'enrollment.stages_enabled','["applied","selected","enrolled"]',sys,sys,'system'),
    (cid,'location.enabled_tables','["site","interaction"]',sys,sys,'system'),
    (cid,'attendance.mode','{"default":"by_session"}',sys,sys,'system');
  -- standard dropdown lists (client_id null = every client)
  foreach lst in array string_to_array('config_keys:case.owner_types,modules.enabled,enrollment.stages_enabled,attendance.mode,assessment.subject_types,interaction.types_enabled,interaction.default_type,sync.window,location.enabled_tables;geo_level:state,district,block,gram_panchayat,village,ward,city,cluster,operational_cluster;site_type:school,centre,anganwadi,health_facility,institution,office,land_parcel,toilet,infrastructure_asset,other;study_arm:treatment,comparison,none;site_status:planned,active,inactive,closed;org_type:ngo,donor,government,company,school_network,enterprise,fpo,shg,supplier,customer,other;org_role:employer,client,donor,partner,grantee,vendor;org_status:active,inactive,closed;program_type:vertical,program,project,intervention,component,level,course,scheme;fee_type:free,paid;cohort_status:planned,running,completed,cancelled;gender:female,male,other,undisclosed;person_status:active,inactive,exited,erased;disability_status:none,has_disability,undisclosed;relationship_type:mother,father,guardian,caregiver,sibling,spouse,mentor,other;verification_status:unverified,verified,disputed;enrollment_role:beneficiary,caregiver,staff,volunteer,facilitator,government_official,lead,stakeholder_contact;enrollment_stage:lead,applied,selected,rejected,enrolled;enrollment_status:active,completed,dropped_out,transferred,inactive;consent_by:self,parent_guardian,institution;status_field:stage,status;assignment_role:teacher,facilitator,field_staff,coordinator,supervisor,mentor,other;session_status:planned,held,cancelled,rescheduled;session_mode:in_person,online,phone,hybrid;attendance_status:present,absent,excused,late,partial;document_type:photo,certificate,lesson_plan,evidence,consent_form,report,other;tool_type:survey,assessment,observation,checklist;tool_status:draft,active,retired;indicator_unit:count,percent,inr,ratio,score,days;direction:higher_is_better,lower_is_better,neutral;frequency:monthly,quarterly,half_yearly,annual,per_round;value_source:calculated,manual_entry,data_submission;value_status:draft,submitted,verified,rejected;target_type:absolute,percent_of_base,budget;period_type:academic_year,term,financial_year,quarter,month,week;content_type:module,video,lesson,worksheet,template,audio,other;channel:whatsapp,in_person,lms,email,sms,other;service_type:government_scheme,bank_account,identity_document,health_service,other;service_status:identified,applied,approved,received,rejected,renewal_due;interaction_type:home_visit,school_visit,centre_visit,field_visit,monitoring_visit,coaching_visit,meeting,counselling,helpline_call,message_thread,focus_group,review_meeting;follow_up_type:contact,training_adoption,livelihood,employment,case;contact_status:reached,not_reached,declined;income_period:monthly,annual;feedback_type:survey_response,complaint,suggestion;priority:low,medium,high;feedback_status:open,in_progress,resolved,closed;round_type:baseline,midline,endline,weekly,monthly,quarterly,annual,other;round_status:planned,open,closed;completion_status:not_started,in_progress,completed;recurrence:none,weekly,monthly,quarterly;task_status:not_started,in_progress,done,blocked,partly_done;risk_level:low,medium,high;case_status:open,in_progress,escalated,closed;transaction_type:disbursement,receipt,fee,expense,refund,donation,income,sale;document_type_fin:invoice,payment;item_type:stock,product;movement_type:received,dispatched,issued,returned,damaged,lost,stock_check;user_status:active,suspended;module:core,mel_framework,delivery,case,education,finance,inventory;access_level:hidden,read_only,editable;employment_type:full_time,part_time,internship,apprenticeship,contract;job_opening_status:open,filled,closed,cancelled;placement_stage:applied,shortlisted,interviewed,offered,joined,rejected,withdrawn,left', ';') loop
    i := 0;
    foreach v in array string_to_array(split_part(lst,':',2), ',') loop
      i := i + 1;
      insert into ids.allowed_value (client_id,list_name,value,label_en,sort_order,is_active,created_by,last_updated_by,source_system)
      values (null, split_part(lst,':',1), v,
        case when split_part(lst,':',1)='config_keys' then initcap(left(replace(v,'_',' '),1))||substr(replace(replace(v,'_',' '),'.',': '),2)
             else upper(left(v,1))||substr(replace(v,'_',' '),2) end, i, true, sys, sys, 'system');
    end loop;
  end loop;
  foreach lst in array string_to_array('gender.female=महिला|gender.male=पुरुष|gender.other=अन्य|gender.undisclosed=नहीं बताया|enrollment_status.active=सक्रिय|enrollment_status.completed=पूर्ण|enrollment_status.dropped_out=बीच में छोड़ा|enrollment_status.transferred=स्थानांतरित|enrollment_status.inactive=निष्क्रिय|enrollment_stage.lead=संभावित|enrollment_stage.applied=आवेदन किया|enrollment_stage.selected=चयनित|enrollment_stage.rejected=अस्वीकृत|enrollment_stage.enrolled=नामांकित|consent_by.self=स्वयं|consent_by.parent_guardian=माता-पिता / अभिभावक|consent_by.institution=संस्था|relationship_type.mother=माँ|relationship_type.father=पिता|relationship_type.guardian=अभिभावक', '|') loop
    update ids.allowed_value set label_hi = split_part(lst,'=',2)
     where client_id is null and list_name = split_part(split_part(lst,'=',1),'.',1) and value = split_part(split_part(lst,'=',1),'.',2);
  end loop;
  update ids.allowed_value set label_en = 'Parent or guardian' where client_id is null and list_name = 'consent_by' and value = 'parent_guardian';
  -- geography (shared reference rows)
  insert into ids.geographic_unit (id,client_id,level,name,parent_id,lgd_code,created_by,last_updated_by,source_system) values
    (st,null,'state','Maharashtra',null,'27',sys,sys,'system'), (di,null,'district','Pune',st,null,sys,sys,'system');
  insert into ids.geographic_unit (client_id,level,name,parent_id,created_by,last_updated_by,source_system)
  select null,'block',b,di,sys,sys,'system' from unnest('{Haveli,Mulshi,Maval}'::text[]) b;
  insert into ids.time_period (id,client_id,name,period_type,start_date,end_date,created_by,last_updated_by,source_system) values
    (fy25,cid,'FY 2025-26','financial_year','2025-04-01','2026-03-31',sys,sys,'system'),
    (fy26,cid,'FY 2026-27','financial_year','2026-04-01','2027-03-31',sys,sys,'system'),
    (ay25,cid,'AY 2025-26','academic_year','2025-06-01','2026-04-30',sys,sys,'system'),
    (ay26,cid,'AY 2026-27','academic_year','2026-06-01','2027-04-30',sys,sys,'system');
  insert into ids.program (id,client_id,name,program_type,start_date,fee_type,eligibility,created_by,last_updated_by,source_system)
  values (prog,cid,'Learning Champions','program','2025-06-01','free','Children in grades 3 to 5 at partner government schools',sys,sys,'system');
  insert into ids.site (client_id,site_type,name,geographic_unit_id,udise_code,status,attributes,created_by,last_updated_by,source_system)
  select cid,'school','ZP School '||x.v,(select id from ids.geographic_unit where name=x.b and level='block'),(27250000000+(random()*899999+100000)::int)::text,'active',jsonb_build_object('villages',x.vil),sys,sys,'system'
  from (values ('Wagholi','Haveli','Wagholi,Kesnand,Lonikand'),('Paud','Mulshi','Paud,Mulshi Khurd,Lavale'),('Talegaon','Maval','Talegaon,Induri,Varale')) x(v,b,vil);
  insert into ids.cohort (client_id,name,program_id,site_id,time_period_id,grade,section,start_date,end_date,status,created_by,last_updated_by,source_system)
  select cid, replace(s2.name,'ZP School ','')||' Grade '||gr||' '||substr(tp.name,4), prog, s2.id, tp.id, gr::text, 'A',
         tp.start_date+14, tp.end_date, case when tp.id=ay26 then 'running' else 'completed' end, sys, sys, 'system'
  from ids.site s2 cross join ids.time_period tp cross join generate_series(3,5) gr
  where s2.client_id=cid and tp.id in (ay25,ay26) and not (tp.id=ay25 and gr=5);
  for s in select id, name, attributes->>'villages' vil from ids.site where client_id=cid order by name loop
    for i in 1..(case when s.name like '%Talegaon' then 166 else 167 end) loop
      n := n + 1; g := 3 + floor(random()*3)::int; fem := random() < 0.5; mom := random() < 0.6;
      sur := sn[1+floor(random()*array_length(sn,1))::int]; byr := 2026-8-g - case when random()<0.25 then 1 else 0 end;
      pid := gen_random_uuid(); gid := gen_random_uuid(); eid := gen_random_uuid();
      insert into ids.person (id,client_id,external_id,gender,birth_year,site_id,status,created_by,last_updated_by,source_system)
        values (pid,cid,'DF-'||lpad(n::text,4,'0'),case when fem then 'female' else 'male' end,byr,s.id,'active',sys,sys,'system'),
               (gid,cid,null,case when mom then 'female' else 'male' end,1982+floor(random()*14)::int,s.id,'active',sys,sys,'system');
      insert into ids.person_pii (person_id,client_id,full_name,phone,date_of_birth,address,disability_status,created_by,last_updated_by,source_system) values
        (pid,cid,(case when fem then fnf[1+floor(random()*array_length(fnf,1))::int] else fnm[1+floor(random()*array_length(fnm,1))::int] end)||' '||sur,null,
         make_date(byr,1+floor(random()*12)::int,1+floor(random()*28)::int),split_part(s.vil,',',1+floor(random()*3)::int),'none',sys,sys,'system'),
        (gid,cid,(case when mom then fnf[1+floor(random()*array_length(fnf,1))::int] else fnm[1+floor(random()*array_length(fnm,1))::int] end)||' '||sur,'90000'||lpad(n::text,5,'0'),
         null,split_part(s.vil,',',1+floor(random()*3)::int),null,sys,sys,'system');
      insert into ids.person_relationship (client_id,person_id,related_person_id,relationship_type,is_primary_caregiver,verification_status,created_by,last_updated_by,source_system)
        values (cid,pid,gid,case when mom then 'mother' else 'father' end,true,'unverified',sys,sys,'system');
      ed := date '2026-06-15' + floor(random()*21)::int; dropped := random() < 0.04;
      insert into ids.enrollment (id,client_id,person_id,program_id,cohort_id,role,stage,time_period_id,grade,enrolled_on,exited_on,exit_reason,status,consent_given,consent_on,consent_by,consent_purpose,consent_expires_on,created_by,last_updated_by,source_system)
        values (eid,cid,pid,prog,(select id from ids.cohort where site_id=s.id and time_period_id=ay26 and grade=g::text),'beneficiary','enrolled',ay26,g::text,ed,
          case when dropped then ed+40+floor(random()*110)::int end, case when dropped then 'Family migrated' end, case when dropped then 'dropped_out' else 'active' end,
          true, ed-5, 'parent_guardian', 'Program participation and progress tracking', '2027-04-30', sys, sys, 'system');
      insert into ids.enrollment_status_change (client_id,enrollment_id,field,from_value,to_value,changed_on,created_by,last_updated_by,source_system)
        values (cid,eid,'stage','applied','enrolled',ed,sys,sys,'system');
      if dropped then
        insert into ids.enrollment_status_change (client_id,enrollment_id,field,from_value,to_value,changed_on,reason,created_by,last_updated_by,source_system)
          select cid,eid,'status','active','dropped_out',exited_on,'Family migrated',sys,sys,'system' from ids.enrollment where id=eid;
      end if;
      if g >= 4 then
        pe := date '2025-06-16' + floor(random()*21)::int;
        insert into ids.enrollment (client_id,person_id,program_id,cohort_id,role,stage,time_period_id,grade,enrolled_on,exited_on,status,consent_given,consent_on,consent_by,consent_purpose,consent_expires_on,created_by,last_updated_by,source_system)
          values (cid,pid,prog,(select id from ids.cohort where site_id=s.id and time_period_id=ay25 and grade=(g-1)::text),'beneficiary','enrolled',ay25,(g-1)::text,pe,'2026-04-30','completed',
            true, pe-5, 'parent_guardian', 'Program participation and progress tracking', '2026-04-30', sys, sys, 'system');
      end if;
    end loop;
  end loop;
end $s$;
