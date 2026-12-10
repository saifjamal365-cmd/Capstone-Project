-- Timeline (UC-16) improvements for imported profiles:
-- * 'education' milestones (started / graduated at HTU)
-- * some certificates and awards have no date on LinkedIn, so the date is optional
--   (the timeline shows undated items at the end)

alter type milestone_type add value if not exists 'education';

-- the default (today) stays for live events such as stage changes
alter table milestones alter column happened_on drop not null;
