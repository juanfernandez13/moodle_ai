<?php
// SOMENTE LABORATÓRIO (http://localhost:3211). Nunca executar no Moodle do IFCE.
//
// Reproduz, por CLI, o roteiro de habilitação de Web Services que a TI faria pela
// interface (docs/WEB_SERVICES_METRICAS.md) e popula um curso fictício para a sonda
// de métricas (scripts/metrics-probe.ts). Idempotente: rodar de novo reaproveita o
// que já existe e só gera um token novo se o anterior não existir.
//
//   docker cp scripts/lab-metrics-setup.php moodle-ai-lab-linux-webserver-1:/tmp/
//   docker exec -u www-data moodle-ai-lab-linux-webserver-1 php /tmp/lab-metrics-setup.php
//
// Saída: JSON com ids (stdout). O token vai para /tmp/moodleia-ws-token (no contêiner),
// nunca para o stdout.

define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->libdir . '/clilib.php');
require_once($CFG->libdir . '/externallib.php');
require_once($CFG->libdir . '/testing/generator/lib.php');
require_once($CFG->libdir . '/completionlib.php');
require_once($CFG->libdir . '/grouplib.php');
require_once($CFG->dirroot . '/group/lib.php');
require_once($CFG->dirroot . '/webservice/lib.php');
require_once($CFG->dirroot . '/mod/assign/locallib.php');
require_once($CFG->dirroot . '/mod/quiz/locallib.php');
require_once($CFG->libdir . '/questionlib.php');

if (strpos($CFG->wwwroot, 'localhost:3211') === false) {
    cli_error('Recusado: este script só roda no laboratório localhost:3211.');
}

global $DB;
$admin = get_admin();
\core\session\manager::set_user($admin);
$syscontext = context_system::instance();
$out = [];

// ---------------------------------------------------------------- Roteiro TI
// Passo 1: Administração > Recursos avançados > "Habilitar serviços web".
set_config('enablewebservices', 1);

// Passo 2: Administração > Servidor > Serviços web > Gerenciar protocolos > REST.
$protocols = array_filter(explode(',', (string)get_config('core', 'webserviceprotocols')));
if (!in_array('rest', $protocols)) {
    $protocols[] = 'rest';
}
set_config('webserviceprotocols', implode(',', $protocols));

// Passo 3: usuário de integração (conta de serviço, sem login interativo).
$gen = new testing_data_generator();
$wsuser = $DB->get_record('user', ['username' => 'ws_moodleia', 'deleted' => 0]);
if (!$wsuser) {
    $wsuser = $gen->create_user([
        'username' => 'ws_moodleia',
        'firstname' => 'Integração',
        'lastname' => 'Moodle IA',
        'email' => 'ws-moodleia@example.invalid',
        'auth' => 'manual',
        'password' => random_string(32),
    ]);
}
$out['wsuserid'] = (int)$wsuser->id;

// Passo 4: papel "Integração Moodle IA" no contexto Sistema, só com o necessário.
// Ficam de fora, de propósito: moodle/user:update e moodle/course:useremail
// (listados como "opcionais" pelo core_enrol_get_enrolled_users).
$caps = [
    // transporte
    'webservice/rest:use',
    // acessar qualquer curso sem estar inscrito (validate_context/require_login)
    'moodle/course:view',
    'moodle/course:viewparticipants',
    'moodle/course:viewhiddencourses',
    // core_enrol_get_enrolled_users (+ lastaccess/lastcourseaccess mesmo com campos ocultos)
    'moodle/user:viewdetails',
    'moodle/user:viewhiddendetails',
    'moodle/site:accessallgroups',
    // tarefas
    'mod/assign:view',
    'mod/assign:grade',
    // notas
    'moodle/grade:viewall',
    'gradereport/user:view',
    // conclusão de atividades de outros usuários
    'report/progress:view',
    // grupos (o core exige "gerenciar" até para listar)
    'moodle/course:managegroups',
    // eventos de calendário por grupo
    'moodle/calendar:manageentries',
    'moodle/calendar:managegroupentries',
    // reaproveitar disciplina: duplicar (backup+restore em curso novo) e importar
    'moodle/backup:backupcourse',
    'moodle/backup:configure',
    'moodle/backup:backuptargetimport',
    'moodle/restore:restorecourse',
    'moodle/restore:configure',
    'moodle/restore:restoretargetimport',
    'moodle/restore:rolldates',
    'moodle/course:create',
    // a restauração recusa recriar o banco de questões sem estas duas ("The questions
    // category 'top' cannot be created by restore"), comprovado no lab
    'moodle/question:add',
    'moodle/question:managecategory',
];
// Sem "mod/<tipo>:view", a atividade fica invisível para o token: some do relatório de
// notas, da conclusão e do total do curso (comprovado no lab com o quiz).
// Concede a visualização de todos os tipos de atividade instalados.
$caps = array_unique(array_merge($caps, array_values($DB->get_fieldset_select('capabilities', 'name',
    "name LIKE ? AND contextlevel = ?", ['mod/%:view', CONTEXT_MODULE]))));
$role = $DB->get_record('role', ['shortname' => 'moodleiaintegracao']);
$roleid = $role ? (int)$role->id : create_role(
    'Integração Moodle IA',
    'moodleiaintegracao',
    'Papel de sistema para o token do Moodle IA (somente leitura de métricas, grupos, calendário e cópia de disciplina).'
);
set_role_contextlevels($roleid, [CONTEXT_SYSTEM]);
foreach ($caps as $cap) {
    assign_capability($cap, CAP_ALLOW, $roleid, $syscontext->id, true);
}
role_assign($roleid, $wsuser->id, $syscontext->id);
$syscontext->mark_dirty();
$out['roleid'] = $roleid;
$out['capabilities'] = array_values($caps);

// Passo 5: serviço externo restrito a usuários autorizados, com as funções.
$functions = [
    'core_webservice_get_site_info',
    'core_course_get_courses_by_field',
    'core_enrol_get_enrolled_users',
    'mod_assign_get_assignments',
    'mod_assign_get_submissions',
    'gradereport_user_get_grade_items',
    'core_completion_get_activities_completion_status',
    'core_course_duplicate_course',
    'core_course_import_course',
    'core_course_get_contents',
    'core_group_get_course_groups',
    'core_calendar_create_calendar_events',
];
$ws = new webservice();
$service = $DB->get_record('external_services', ['shortname' => 'moodleia_metricas']);
if (!$service) {
    $serviceid = $ws->add_external_service((object)[
        'name' => 'Moodle IA - métricas',
        'shortname' => 'moodleia_metricas',
        'enabled' => 1,
        'restrictedusers' => 1,
        'downloadfiles' => 0,
        'uploadfiles' => 0,
        'requiredcapability' => '',
    ]);
} else {
    $serviceid = (int)$service->id;
}
foreach ($functions as $fname) {
    if (!$ws->service_function_exists($fname, $serviceid)) {
        $ws->add_external_function_to_service($fname, $serviceid);
    }
}
if (!$DB->record_exists('external_services_users', ['externalserviceid' => $serviceid, 'userid' => $wsuser->id])) {
    $ws->add_ws_authorised_user((object)[
        'externalserviceid' => $serviceid,
        'userid' => $wsuser->id,
        'iprestriction' => '',
        'validuntil' => 0,
    ]);
}
$out['serviceid'] = $serviceid;
$out['functions'] = $functions;

// Passo 6: token permanente para o usuário de integração nesse serviço.
$tokenrec = $DB->get_record('external_tokens', ['externalserviceid' => $serviceid, 'userid' => $wsuser->id,
    'tokentype' => EXTERNAL_TOKEN_PERMANENT]);
$token = $tokenrec ? $tokenrec->token :
    external_generate_token(EXTERNAL_TOKEN_PERMANENT, $serviceid, $wsuser->id, $syscontext, 0, '');
file_put_contents('/tmp/moodleia-ws-token', $token);
$out['token'] = 'gravado em /tmp/moodleia-ws-token';


// ---------------------------------------------------------------- Curso fictício
// Cada bloco confere se já existe, para o script poder ser executado de novo.
$now = time();
$day = DAYSECS;
$course = $DB->get_record('course', ['shortname' => 'LAB-METRICAS-2026-1']) ?: $gen->create_course([
    'fullname' => 'Laboratório de Métricas 2026.1 (fictício)',
    'shortname' => 'LAB-METRICAS-2026-1',
    'category' => 1,
    'enablecompletion' => 1,
    'numsections' => 3,
]);
$coursecontext = context_course::instance($course->id);
$out['courseid'] = (int)$course->id;

$findcm = function (string $modname, string $name) use ($DB, $course) {
    $inst = $DB->get_record($modname, ['course' => $course->id, 'name' => $name]);
    if (!$inst) {
        return null;
    }
    $cm = get_coursemodule_from_instance($modname, $inst->id, $course->id);
    $inst->cmid = $cm->id;
    return $inst;
};

// Alunos fictícios.
$names = [
    ['Ana', 'Exemplo'], ['Bruno', 'Teste'], ['Carla', 'Fictícia'],
    ['Diego', 'Amostra'], ['Elisa', 'Modelo'], ['Fábio', 'Simulado'],
];
$students = [];
foreach ($names as $i => [$first, $last]) {
    $n = $i + 1;
    $u = $DB->get_record('user', ['username' => "lab.aluno{$n}"]) ?: $gen->create_user([
        'username' => "lab.aluno{$n}", 'firstname' => $first, 'lastname' => $last,
        'email' => "lab.aluno{$n}@example.invalid",
    ]);
    if (!is_enrolled($coursecontext, $u->id)) {
        $gen->enrol_user($u->id, $course->id, 'student');
    }
    $students[$n] = $u;
}

// Polos como grupos.
foreach (['Polo Fortaleza (fictício)' => [1, 2, 3], 'Polo Sobral (fictício)' => [4, 5, 6]] as $gname => $members) {
    $gid = groups_get_group_by_name($course->id, $gname) ?: $gen->create_group(['courseid' => $course->id, 'name' => $gname])->id;
    foreach ($members as $n) {
        groups_add_member($gid, $students[$n]->id);
    }
}

// Tarefa vencida (há 3 dias) e tarefa futura (7 dias), com conclusão por envio.
$assigngen = $gen->get_plugin_generator('mod_assign');
$assigns = [
    'Tarefa 1 - Mapa conceitual (vencida)' => [1, $now - 10 * $day, $now - 3 * $day],
    'Tarefa 2 - Relatório (prazo em 7 dias)' => [2, $now - $day, $now + 7 * $day],
];
foreach ($assigns as $aname => [$section, $from, $due]) {
    if (!$findcm('assign', $aname)) {
        $assigngen->create_instance([
            'course' => $course->id, 'section' => $section, 'name' => $aname,
            'allowsubmissionsfromdate' => $from, 'duedate' => $due, 'cutoffdate' => 0,
            'grade' => 10, 'submissiondrafts' => 0, 'sendstudentnotifications' => 0,
            'assignsubmission_onlinetext_enabled' => 1,
            'completion' => COMPLETION_TRACKING_AUTOMATIC, 'completionsubmit' => 1,
        ]);
    }
}
$late = $findcm('assign', 'Tarefa 1 - Mapa conceitual (vencida)');

// Alunos 1-4 enviaram a Tarefa 1 (o 4 depois do prazo); 5 e 6 não enviaram.
foreach ([1, 2, 3, 4] as $n) {
    $sub = $DB->get_record('assign_submission', ['assignment' => $late->id, 'userid' => $students[$n]->id, 'latest' => 1]);
    if (!$sub || $sub->status !== 'submitted') {
        $assigngen->create_submission([
            'userid' => $students[$n]->id, 'cmid' => $late->cmid,
            'onlinetext' => '<p>Envio fictício do aluno ' . $n . '.</p>',
        ]);
    }
}
\core\session\manager::set_user($admin);
// Datas de envio: 1-3 dentro do prazo (5 dias atrás), 4 depois do prazo (1 dia atrás).
foreach ([1 => 5 * $day, 2 => 5 * $day, 3 => 4 * $day, 4 => $day] as $n => $ago) {
    $DB->set_field('assign_submission', 'timemodified', $now - $ago,
        ['assignment' => $late->id, 'userid' => $students[$n]->id]);
}

// Notas da Tarefa 1 (o aluno 4 ainda sem nota).
[$c, $cm] = get_course_and_cm_from_cmid($late->cmid, 'assign');
$assign = new assign(context_module::instance($cm->id), $cm, $c);
foreach ([1 => 9.0, 2 => 7.5, 3 => 5.0] as $n => $value) {
    $grade = $assign->get_user_grade($students[$n]->id, true);
    if ((float)$grade->grade !== $value) {
        $grade->grade = $value;
        $grade->grader = $admin->id;
        $assign->update_grade($grade);
    }
}

// Quiz com duas questões V/F (verdadeiro é a correta). Tentativas reais de 4 alunos.
$quizname = 'Quiz 1 - Conceitos básicos';
$quiz = $findcm('quiz', $quizname);
if (!$quiz) {
    $quiz = $gen->get_plugin_generator('mod_quiz')->create_instance([
        'course' => $course->id, 'section' => 2, 'name' => $quizname,
        'grade' => 10, 'sumgrades' => 2,
        'completion' => COMPLETION_TRACKING_AUTOMATIC, 'completionusegrade' => 1,
    ]);
}
if (!$DB->record_exists('quiz_slots', ['quizid' => $quiz->id])) {
    // O gerador de questões do core depende do PHPUnit; usa a API do tipo de questão.
    $cat = question_make_default_categories([$coursecontext]);
    foreach ([1, 2] as $k) {
        $q = (object)['category' => $cat->id, 'qtype' => 'truefalse', 'createdby' => $admin->id];
        $form = (object)[
            'category' => $cat->id . ',' . $coursecontext->id,
            'name' => "VF {$k} (fictícia)",
            'questiontext' => ['text' => "<p>Afirmação fictícia {$k}: verdadeira.</p>", 'format' => FORMAT_HTML],
            'generalfeedback' => ['text' => '', 'format' => FORMAT_HTML],
            'defaultmark' => 1, 'penalty' => 1, 'correctanswer' => 1, 'showstandardinstruction' => 0,
            'feedbacktrue' => ['text' => '', 'format' => FORMAT_HTML],
            'feedbackfalse' => ['text' => '', 'format' => FORMAT_HTML],
        ];
        $saved = question_bank::get_qtype('truefalse')->save_question($q, $form);
        quiz_add_quiz_question($saved->id, $quiz);
    }
    quiz_update_sumgrades($quiz);
}
$quizgen = $gen->get_plugin_generator('mod_quiz');
foreach ([1 => ['True', 'True'], 2 => ['True', 'False'], 3 => ['False', 'False'], 5 => ['True', 'True']] as $n => $ans) {
    if ($DB->record_exists('quiz_attempts', ['quiz' => $quiz->id, 'userid' => $students[$n]->id, 'state' => 'finished'])) {
        continue;
    }
    \core\session\manager::set_user($students[$n]);
    $attempt = $quizgen->create_attempt($quiz->id, $students[$n]->id);
    // Mesmo que o gerador faz, mas pela API pública do quiz_attempt (fora do PHPUnit).
    $attemptobj = quiz_attempt::create($attempt->id);
    $postdata = [];
    foreach ([1 => $ans[0], 2 => $ans[1]] as $slot => $summary) {
        $qa = $attemptobj->get_question_attempt($slot);
        $postdata[$qa->get_control_field_name('sequencecheck')] = (string)$qa->get_sequence_check_count();
        $postdata[$qa->get_flag_field_name()] = '0';
        foreach ($qa->get_question()->un_summarise_response($summary) as $name => $value) {
            $postdata[$qa->get_qt_field_name($name)] = (string)$value;
        }
    }
    $attemptobj->process_submitted_actions(time(), false, $postdata);
    $attemptobj->process_finish(time(), false);
}
\core\session\manager::set_user($admin);

// Recalcula conclusão das atividades automáticas.
rebuild_course_cache($course->id, true);
$course = get_course($course->id);
$completion = new completion_info($course);
$modinfo = get_fast_modinfo($course);
foreach ([$late->cmid, $quiz->cmid] as $cmid) {
    foreach ($students as $u) {
        $completion->update_state($modinfo->get_cm($cmid), COMPLETION_UNKNOWN, $u->id);
    }
}

// Último acesso (site e curso). Aluno 6 nunca entrou.
$access = [1 => 2 * HOURSECS, 2 => 1 * $day, 3 => 4 * $day, 4 => 9 * $day, 5 => 15 * $day];
foreach ($access as $n => $ago) {
    $DB->set_field('user', 'lastaccess', $now - $ago, ['id' => $students[$n]->id]);
    $DB->delete_records('user_lastaccess', ['userid' => $students[$n]->id, 'courseid' => $course->id]);
    $DB->insert_record('user_lastaccess', (object)[
        'userid' => $students[$n]->id, 'courseid' => $course->id, 'timeaccess' => $now - $ago,
    ]);
}

// Logs sintéticos de navegação, para a estimativa de tempo pelo banco.
// Sessões: [aluno, dias atrás, cliques, intervalo em minutos].
if (!$DB->record_exists('logstore_standard_log', ['courseid' => $course->id, 'origin' => 'labsint'])) {
    $sessions = [[1, 1, 13, 5], [1, 3, 7, 10], [2, 2, 9, 6], [3, 4, 4, 15], [4, 9, 2, 40], [5, 15, 1, 0]];
    foreach ($sessions as [$n, $daysago, $clicks, $gap]) {
        $start = $now - $daysago * $day;
        for ($k = 0; $k < $clicks; $k++) {
            $DB->insert_record('logstore_standard_log', (object)[
                'eventname' => '\\core\\event\\course_viewed', 'component' => 'core',
                'action' => 'viewed', 'target' => 'course', 'crud' => 'r', 'edulevel' => 2,
                'contextid' => $coursecontext->id, 'contextlevel' => CONTEXT_COURSE,
                'contextinstanceid' => $course->id, 'userid' => $students[$n]->id,
                'courseid' => $course->id, 'anonymous' => 0, 'other' => 'N;',
                'timecreated' => $start + $k * $gap * MINSECS, 'origin' => 'labsint', 'ip' => '127.0.0.1',
            ]);
        }
    }
}

// Curso destino vazio para testar a importação de conteúdo.
$target = $DB->get_record('course', ['shortname' => 'LAB-METRICAS-2026-2']) ?: $gen->create_course([
    'fullname' => 'Laboratório de Métricas 2026.2 (fictício, destino)',
    'shortname' => 'LAB-METRICAS-2026-2',
    'category' => 1,
]);
$out['targetcourseid'] = (int)$target->id;
$out['students'] = array_map(fn($u) => (int)$u->id, $students);
$out['assignlate_cmid'] = (int)$late->cmid;
$out['quiz_cmid'] = (int)$quiz->cmid;

echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), "\n";
