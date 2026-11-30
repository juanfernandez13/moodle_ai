<?php
// SOMENTE LABORATÓRIO (http://localhost:3211). Somente leitura: não altera nada.
//
// 1. Prova que o Moodle não tem função de Web Service padrão para "tempo de acesso".
// 2. Estima o tempo na disciplina pelos logs (mesma ideia do block_dedication):
//    soma os intervalos entre cliques consecutivos menores que um limite de sessão.
//
//   docker cp scripts/lab-metrics-timespent.php moodle-ai-lab-linux-webserver-1:/tmp/
//   docker exec -u www-data moodle-ai-lab-linux-webserver-1 php /tmp/lab-metrics-timespent.php [shortname] [limite_min]

define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
if (strpos($CFG->wwwroot, 'localhost:3211') === false) {
    fwrite(STDERR, "Recusado: só no laboratório.\n");
    exit(2);
}
global $DB;
$shortname = $argv[1] ?? 'LAB-METRICAS-2026-1';
$limitmin = (int)($argv[2] ?? 30);

// 1. Todas as funções de Web Service instaladas, não só as do serviço.
$all = $DB->get_fieldset_select('external_functions', 'name', '1 = 1');
$suspects = array_values(array_filter($all, fn($n) => preg_match('/dedicat|timespent|time_spent|duration|log/i', $n)));
echo "Funções de Web Service instaladas: " . count($all) . "\n";
echo "Nomes com dedicat|timespent|duration|log: " . (implode(', ', $suspects) ?: 'nenhum') . "\n";
$pm = core_plugin_manager::instance();
echo "block_dedication instalado: " . ($pm->get_plugin_info('block_dedication') ? 'sim' : 'não') . "\n";
echo "Leitor de logs ativo: " . get_config('tool_log', 'enabled_stores') . "\n\n";

// 2. Estimativa pelos logs. LAG() existe no PostgreSQL e no MySQL 8 / MariaDB 10.2+.
$course = $DB->get_record('course', ['shortname' => $shortname], '*', MUST_EXIST);
$sql = "SELECT userid,
               SUM(CASE WHEN gap <= :limit1 THEN gap ELSE 0 END) AS seconds,
               SUM(CASE WHEN gap IS NULL OR gap > :limit2 THEN 1 ELSE 0 END) AS sessions,
               COUNT(*) AS clicks
          FROM (SELECT l.userid,
                       l.timecreated - LAG(l.timecreated) OVER (PARTITION BY l.userid ORDER BY l.timecreated) AS gap
                  FROM {logstore_standard_log} l
                 WHERE l.courseid = :courseid AND l.userid > 0 AND l.anonymous = 0) t
      GROUP BY userid";
$rows = $DB->get_records_sql($sql, ['limit1' => $limitmin * 60, 'limit2' => $limitmin * 60, 'courseid' => $course->id]);
echo "Tempo estimado em {$course->shortname} (limite entre cliques: {$limitmin} min)\n";
// Só alunos da disciplina (o admin e o próprio token também geram logs).
$studentrole = $DB->get_record('role', ['shortname' => 'student'], 'id', MUST_EXIST);
$users = get_role_users($studentrole->id, context_course::instance($course->id), false, 'u.id, u.firstname, u.lastname', 'u.firstname');
foreach ($users as $u) {
    $r = $rows[$u->id] ?? (object)['seconds' => 0, 'sessions' => 0, 'clicks' => 0];
    printf("  - %-16s %5.2f h  em %d sessões, %d cliques\n", "$u->firstname $u->lastname",
        $r->seconds / 3600, $r->sessions, $r->clicks);
}
