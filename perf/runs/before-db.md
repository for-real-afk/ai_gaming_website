| query (PGlite, 1000 people, 5339 score rows) | median ms (5 runs) | rows |
|---|---:|---:|
| overall_leaderboard | 77.5 | 1030 |
| team_leaderboard | 48.2 | 17 |
| day_leaderboard(5) | 59.9 | 692 |
| game_leaderboard(agent-breaker) | 45.6 | 761 |
| game_leaderboard(honeyhollow-heist) | 38.8 | 694 |
| challenge_leaderboard(1) | 25.4 | 641 |
| challenge_leaderboard(week) | 35.6 | 1007 |
| my row: scores by player | 0.9 | 4 |

#### ledger_points body (feeds overall/day/team)
```
HashAggregate (actual time=82.122..82.986 rows=1030.00 loops=1)
  Group Key: unnamed_subquery.player_email
  Batches: 1  Memory Usage: 377kB
  Buffers: shared hit=163
  ->  Append (actual time=13.297..75.336 rows=5339.00 loops=1)
        Buffers: shared hit=163
        ->  Subquery Scan on unnamed_subquery (actual time=13.291..59.466 rows=2860.00 loops=1)
              Buffers: shared hit=97
              ->  Hash Join (actual time=13.272..56.286 rows=2860.00 loops=1)
                    Hash Cond: (gp.activity_id = a.id)
                    Buffers: shared hit=97
                    ->  Hash Left Join (actual time=13.031..30.985 rows=2860.00 loops=1)
                          Hash Cond: (gp.player_email = hp.player_email)
                          Join Filter: (gp.activity_id = 'honeyhollow-heist'::text)
                          Rows Removed by Join Filter: 2150
                          Buffers: shared hit=96
                          ->  Subquery Scan on gp (actual time=0.067..13.368 rows=2860.00 loops=1)
                                Filter: (gp.player_email IS NOT NULL)
                                Buffers: shared hit=66
                                ->  Hash Join (actual time=0.052..10.496 rows=2860.00 loops=1)
                                      Hash Cond: (s.activity_id = a_1.id)
                                      Buffers: shared hit=66
                                      ->  Seq Scan on scores s (actual time=0.013..4.478 rows=5339.00 loops=1)
                                            Buffers: shared hit=65
                                      ->  Hash (actual time=0.028..0.030 rows=4.00 loops=1)
                                            Buckets: 1024  Batches: 1  Memory Usage: 5kB
                                            Buffers: shared hit=1
                                            ->  Seq Scan on activities a_1 (actual time=0.011..0.018 rows=4.00 loops=1)
                                                  Filter: (is_scored AND (kind <> 'challenge'::activity_kind))
                                                  Rows Removed by Filter: 4
                                                  Buffers: shared hit=1
                          ->  Hash (actual time=12.947..12.951 rows=1015.00 loops=1)
                                Buckets: 1024  Batches: 1  Memory Usage: 51kB
                                Buffers: shared hit=30
                                ->  Subquery Scan on hp (actual time=8.857..11.699 rows=1015.00 loops=1)
                                      Buffers: shared hit=30
                                      ->  HashAggregate (actual time=8.854..10.149 rows=1015.00 loops=1)
                                            Group Key: heist_progress.player_email
                                            Batches: 1  Memory Usage: 113kB
                                            Buffers: shared hit=30
                                            ->  Seq Scan on heist_progress (actual time=0.007..3.527 rows=3570.00 loops=1)
                                                  Buffers: shared hit=30
                    ->  Hash (actual time=0.162..0.163 rows=8.00 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 5kB
                          Buffers: shared hit=1
                          ->  Seq Scan on activities a (actual time=0.091..0.103 rows=8.00 loops=1)
                                Buffers: shared hit=1
        ->  Subquery Scan on unnamed_subquery_1 (actual time=0.192..11.056 rows=2479.00 loops=1)
              Buffers: shared hit=66
              ->  Hash Join (actual time=0.189..9.052 rows=2479.00 loops=1)
                    Hash Cond: (s_1.activity_id = a_2.id)
                    Buffers: shared hit=66
                    ->  Seq Scan on scores s_1 (actual time=0.035..4.243 rows=5339.00 loops=1)
                          Filter: (player_email IS NOT NULL)
                          Buffers: shared hit=65
                    ->  Hash (actual time=0.022..0.023 rows=4.00 loops=1)
                          Buckets: 1024  Batches: 1  Memory Usage: 5kB
                          Buffers: shared hit=1
                          ->  Seq Scan on activities a_2 (actual time=0.010..0.014 rows=4.00 loops=1)
                                Filter: (kind = 'challenge'::activity_kind)
                                Rows Removed by Filter: 4
                                Buffers: shared hit=1
        ->  Subquery Scan on unnamed_subquery_2 (actual time=0.045..0.046 rows=0.00 loops=1)
              ->  Seq Scan on score_adjustments sa (actual time=0.043..0.044 rows=0.00 loops=1)
                    Filter: (target_kind = 'person'::text)
Planning:
  Buffers: shared hit=16
Planning Time: 2.589 ms
Execution Time: 83.831 ms
```

#### game_results for one game
```
Hash Left Join (actual time=10.337..14.961 rows=761.00 loops=1)
  Hash Cond: (gp.player_email = hp.player_email)
  Join Filter: (gp.activity_id = 'honeyhollow-heist'::text)
  Rows Removed by Join Filter: 753
  Buffers: shared hit=96
  ->  Subquery Scan on gp (actual time=2.968..5.443 rows=761.00 loops=1)
        Filter: (gp.player_email IS NOT NULL)
        Buffers: shared hit=66
        ->  WindowAgg (actual time=2.965..4.791 rows=761.00 loops=1)
              Window: w1 AS (ORDER BY (CASE WHEN (a.scoring_type = 'higher_is_better'::scoring_type) THEN (- s.score) ELSE s.score END), s.reached_at ROWS UNBOUNDED PRECEDING)
              Storage: Memory  Maximum Storage: 17kB
              Buffers: shared hit=66
              ->  Sort (actual time=2.954..3.309 rows=761.00 loops=1)
                    Sort Key: (CASE WHEN (a.scoring_type = 'higher_is_better'::scoring_type) THEN (- s.score) ELSE s.score END), s.reached_at
                    Sort Method: quicksort  Memory: 72kB
                    Buffers: shared hit=66
                    ->  Nested Loop (actual time=0.043..2.134 rows=761.00 loops=1)
                          Buffers: shared hit=66
                          ->  Seq Scan on activities a (actual time=0.027..0.030 rows=1.00 loops=1)
                                Filter: (is_scored AND (kind <> 'challenge'::activity_kind) AND (id = 'agent-breaker'::text))
                                Rows Removed by Filter: 7
                                Buffers: shared hit=1
                          ->  Seq Scan on scores s (actual time=0.009..1.350 rows=761.00 loops=1)
                                Filter: (activity_id = 'agent-breaker'::text)
                                Rows Removed by Filter: 4578
                                Buffers: shared hit=65
  ->  Hash (actual time=7.341..7.344 rows=1015.00 loops=1)
        Buckets: 1024  Batches: 1  Memory Usage: 51kB
        Buffers: shared hit=30
        ->  Subquery Scan on hp (actual time=5.130..6.644 rows=1015.00 loops=1)
              Buffers: shared hit=30
              ->  HashAggregate (actual time=5.129..5.820 rows=1015.00 loops=1)
                    Group Key: heist_progress.player_email
                    Batches: 1  Memory Usage: 113kB
                    Buffers: shared hit=30
                    ->  Seq Scan on heist_progress (actual time=0.009..2.038 rows=3570.00 loops=1)
                          Buffers: shared hit=30
Planning:
  Buffers: shared hit=1
Planning Time: 1.681 ms
Execution Time: 15.390 ms
```
