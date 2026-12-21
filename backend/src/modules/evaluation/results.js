/** Scores this far apart on one criterion deserve a discussion. */
const GAP_TO_CHECK = 2;

const round2 = (n) => Math.round(n * 100) / 100;
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;

/** What a round needs to load for its results to be computed. */
export const resultsInclude = {
  criteria: { omit: { gridId: true }, orderBy: { position: 'asc' } },
  candidates: {
    include: {
      application: {
        select: {
          id: true,
          status: true,
          candidate: { select: { id: true, firstName: true, lastName: true } },
          hiredLocation: { select: { id: true, city: true } },
        },
      },
      opinions: {
        select: {
          side: true,
          verdict: true,
          comment: true,
          updatedAt: true,
          author: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { side: 'asc' },
      },
    },
  },
  interviews: {
    where: { status: { not: 'CANCELLED' } },
    select: {
      id: true,
      type: true,
      status: true,
      applicationId: true,
      assignments: {
        where: { withdrawnAt: null },
        select: {
          evaluator: { select: { id: true, firstName: true, lastName: true } },
          evaluation: { select: { comment: true, submittedAt: true, scores: true } },
        },
      },
    },
  },
};

function submittedScores(interviews) {
  return interviews.flatMap((interview) =>
    interview.assignments
      .filter((a) => a.evaluation?.submittedAt)
      .flatMap(({ evaluator, evaluation }) =>
        evaluation.scores.map(({ criterionId, value, comment }) => ({
          criterionId,
          value,
          comment,
          evaluator,
          interviewId: interview.id,
        })),
      ),
  );
}

function scoreCriteria(criteria, scores) {
  return criteria.map(({ id, name, level, weight }) => {
    const own = scores.filter((s) => s.criterionId === id);
    const values = own.map((s) => s.value);
    const gap = values.length ? Math.max(...values) - Math.min(...values) : 0;
    return {
      criterionId: id,
      name,
      level,
      weight,
      average: values.length ? round2(mean(values)) : null,
      gap,
      toCheck: gap >= GAP_TO_CHECK,
      scores: own.map(({ criterionId, ...score }) => score),
    };
  });
}

/** Average of the criteria, each counting as much as its weight. Null without any score. */
function weightedAverage(criteria) {
  const scored = criteria.filter((c) => c.average !== null);
  if (!scored.length) return null;
  const weights = scored.reduce((sum, c) => sum + c.weight, 0);
  return round2(scored.reduce((sum, c) => sum + c.average * c.weight, 0) / weights);
}

/** Results of every candidate of a round, best first. Equal averages share the same rank. */
export function computeResults(round) {
  const results = round.candidates.map((entry) => {
    const interviews = round.interviews.filter((i) => i.applicationId === entry.applicationId);
    const criteria = scoreCriteria(round.criteria, submittedScores(interviews));
    return {
      applicationId: entry.applicationId,
      status: entry.application.status,
      candidate: entry.application.candidate,
      hiredLocation: entry.application.hiredLocation,
      average: weightedAverage(criteria),
      criteria,
      comments: interviews.flatMap((interview) =>
        interview.assignments
          .filter((a) => a.evaluation?.submittedAt)
          .map((a) => ({ interviewId: interview.id, type: interview.type, evaluator: a.evaluator, comment: a.evaluation.comment })),
      ),
      pendingInterviews: interviews.filter((i) => i.status !== 'COMPLETED').length,
      recommendation: entry.recommendation,
      recruiterComment: entry.recruiterComment,
      opinions: entry.opinions,
      mediation: presentMediation(entry),
      agreement: agreementOf(entry.opinions),
    };
  });
  results.sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
  return results.map((result) => ({
    rank: result.average === null ? null : 1 + results.filter((r) => r.average > result.average).length,
    ...result,
  }));
}

export const presentMediation = ({ mediationVerdict, mediationArguments, mediatedAt }) =>
  mediationVerdict && { verdict: mediationVerdict, arguments: mediationArguments, mediatedAt };

/** Where the DRH and the manager stand on one candidate. */
export function agreementOf(opinions) {
  if (opinions.length < 2) return 'WAITING';
  const [a, b] = opinions.map((o) => o.verdict);
  if (a === 'INSUFFICIENT_INFO' || b === 'INSUFFICIENT_INFO') return 'INSUFFICIENT_INFO';
  if (a !== b) return 'DISAGREEMENT';
  return a === 'ACCEPT' ? 'AGREED_TO_ACCEPT' : 'AGREED_TO_REFUSE';
}
