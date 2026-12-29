-- SynthUX Phase 4 Practical SQL Walkthrough
-- Run these inside pgAdmin Query Tool (or psql) connected to the "synthux" database.

-- 1. INSERT: Create a demo user, project, mission, agent, and defect inside a transaction
BEGIN;

INSERT INTO users (email, full_name, role)
VALUES ('mentor@synthux.dev', 'Sumanth Developer', 'developer')
ON CONFLICT (email) DO NOTHING;

INSERT INTO projects (user_id, name, base_url, github_repo)
SELECT id, 'Demo Storefront', 'https://example.com', 'sumanth/demo-storefront'
FROM users
WHERE email = 'mentor@synthux.dev';

INSERT INTO missions (project_id, target_url, status, started_at)
SELECT id, 'https://example.com', 'running', NOW()
FROM projects
WHERE name = 'Demo Storefront'
LIMIT 1;

INSERT INTO agents (mission_id, persona, persona_label, status, current_url, step_count)
SELECT id, 'accessibility_user', 'Accessibility User', 'running', 'https://example.com', 3
FROM missions
ORDER BY created_at DESC
LIMIT 1;

INSERT INTO defects (mission_id, agent_id, title, description, severity, category, page_url)
SELECT m.id, a.id,
  'Low contrast on primary CTA button',
  'White text on light cyan background has contrast ratio 2.4:1 (below WCAG AA 4.5:1).',
  'high',
  'accessibility',
  'https://example.com'
FROM missions m
JOIN agents a ON a.mission_id = m.id
ORDER BY m.created_at DESC
LIMIT 1;

COMMIT;

-- 2. SELECT + WHERE + ORDER BY: View all missions newest first
SELECT id, target_url, status, created_at
FROM missions
ORDER BY created_at DESC;

-- 3. JOIN: Combine missions, agents, and defects in one result
SELECT
  m.target_url,
  m.status AS mission_status,
  a.persona_label,
  d.severity,
  d.title AS defect_title
FROM missions m
JOIN agents a ON a.mission_id = m.id
LEFT JOIN defects d ON d.agent_id = a.id
ORDER BY m.created_at DESC;

-- 4. GROUP BY + COUNT: Count defects per severity
SELECT severity, COUNT(*) AS defect_count
FROM defects
GROUP BY severity
ORDER BY defect_count DESC;

-- 5. UPDATE: Mark the running mission completed
UPDATE missions
SET status = 'completed', completed_at = NOW()
WHERE status = 'running';

-- 6. DELETE (Safe check with WHERE): Delete only low-severity demo defects if needed
-- DELETE FROM defects WHERE severity = 'low';
