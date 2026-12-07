-- Save larger QA-selected question pools without altering the 50-question exam engine.
BEGIN;
CREATE TABLE IF NOT EXISTS public.qa_exam_question_pools (
  exam_month date PRIMARY KEY,
  title text NOT NULL DEFAULT 'Bài kiểm tra CSKH định kỳ',
  question_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid DEFAULT auth.uid(),
  CONSTRAINT qa_exam_question_pools_json_array CHECK (jsonb_typeof(question_ids)='array')
);
ALTER TABLE public.qa_exam_question_pools ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa_exam_question_pools TO authenticated;
DROP POLICY IF EXISTS "QA manage exam question pools" ON public.qa_exam_question_pools;
CREATE POLICY "QA manage exam question pools" ON public.qa_exam_question_pools FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'))
WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.role='admin'));
COMMIT;