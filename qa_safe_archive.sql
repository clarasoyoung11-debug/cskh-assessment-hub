-- CSKH Assessment Hub: safe archive rather than destructive deletion.
-- Run once in Supabase SQL Editor as project owner.
-- Keeps question IDs and historical exam sets untouched.
BEGIN;
CREATE TABLE IF NOT EXISTS public.qa_archived_questions (
  question_id text PRIMARY KEY,
  archived_at timestamptz NOT NULL DEFAULT now(),
  archived_by uuid DEFAULT auth.uid()
);
CREATE TABLE IF NOT EXISTS public.qa_archived_exam_sets (
  set_id text PRIMARY KEY,
  archived_at timestamptz NOT NULL DEFAULT now(),
  archived_by uuid DEFAULT auth.uid()
);
ALTER TABLE public.qa_archived_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qa_archived_exam_sets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.qa_archived_questions TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.qa_archived_exam_sets TO authenticated;
DROP POLICY IF EXISTS "QA manage archived questions" ON public.qa_archived_questions;
CREATE POLICY "QA manage archived questions" ON public.qa_archived_questions
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'));
DROP POLICY IF EXISTS "QA manage archived exam sets" ON public.qa_archived_exam_sets;
CREATE POLICY "QA manage archived exam sets" ON public.qa_archived_exam_sets
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'));
COMMIT;
