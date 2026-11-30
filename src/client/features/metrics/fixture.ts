import type { CourseMetrics } from "../../../shared/metrics.ts";

/** Só para o teste na tela (`?teste`, nunca na versão publicada): uma turma de mentira, com nomes inventados. */
export function demoMetrics(): CourseMetrics {
  return {
    courseId: 999,
    courseName: "Confeitaria básica (turma de teste)",
    readAt: new Date().toISOString(),
    completionActivities: 6,
    notes: [],
    activities: [
      {cmid:101,kind:"assign",name:"Tarefa 1 · Pão de ló",due:"12/02/2027 23:59",average:7.8,done:21,overdue:1},
      {cmid:102,kind:"quiz",name:"Quiz 1 · Massas",due:"13/02/2027 23:59",average:7.1,done:22,overdue:0},
      {cmid:103,kind:"assign",name:"Tarefa 2 · Creme",due:"26/02/2027 23:59",average:6.9,done:15,overdue:7},
      {cmid:104,kind:"quiz",name:"Quiz 2 · Recheios",due:"27/02/2027 23:59",average:6.4,done:22,overdue:0},
      {cmid:105,kind:"quiz",name:"Quiz 3 · Coberturas",due:"12/03/2027 23:59",average:null,done:9,overdue:0},
    ],
    students: [
      {id:9001,name:"Ana Lima",group:"Polo Centro",lastAccess:7200,grade:9.4,completed:6,missing:[]},
      {id:9002,name:"Bruno Costa",group:"Polo Centro",lastAccess:90000,grade:8.7,completed:5,missing:[]},
      {id:9003,name:"Carla Dias",group:"Polo Serra",lastAccess:7200,grade:8.1,completed:5,missing:[]},
      {id:9004,name:"Diego Rocha",group:"Polo Serra",lastAccess:781200,grade:4.6,completed:2,missing:[103]},
      {id:9005,name:"Elisa Nunes",group:"Polo Centro",lastAccess:176400,grade:7.9,completed:5,missing:[]},
      {id:9006,name:"Fábio Melo",group:"Polo Serra",lastAccess:null,grade:null,completed:0,missing:[101,103]},
      {id:9007,name:"Gabriela Pires",group:"Polo Centro",lastAccess:262800,grade:7.2,completed:4,missing:[]},
      {id:9008,name:"Heitor Alves",group:"Polo Serra",lastAccess:1299600,grade:3.8,completed:2,missing:[103]},
      {id:9009,name:"Iara Souza",group:"Polo Centro",lastAccess:90000,grade:8.9,completed:5,missing:[]},
      {id:9010,name:"João Ramos",group:"Polo Serra",lastAccess:349200,grade:6.3,completed:4,missing:[103]},
      {id:9011,name:"Karina Lopes",group:"Polo Centro",lastAccess:7200,grade:9.1,completed:6,missing:[]},
      {id:9012,name:"Lucas Freitas",group:"Polo Serra",lastAccess:694800,grade:5.2,completed:3,missing:[]},
      {id:9013,name:"Marina Teles",group:"Polo Centro",lastAccess:176400,grade:7.6,completed:5,missing:[]},
      {id:9014,name:"Nícolas Barros",group:"Polo Serra",lastAccess:90000,grade:6.8,completed:4,missing:[103]},
      {id:9015,name:"Olívia Moura",group:"Polo Centro",lastAccess:7200,grade:8.4,completed:5,missing:[]},
      {id:9016,name:"Pedro Cunha",group:"Polo Serra",lastAccess:1904400,grade:2.1,completed:1,missing:[103]},
      {id:9017,name:"Rafaela Vidal",group:"Polo Centro",lastAccess:262800,grade:7.4,completed:4,missing:[]},
      {id:9018,name:"Sérgio Prado",group:"Polo Serra",lastAccess:435600,grade:6.1,completed:3,missing:[]},
      {id:9019,name:"Tainá Rocha",group:"Polo Centro",lastAccess:90000,grade:8,completed:5,missing:[]},
      {id:9020,name:"Ulisses Neves",group:"Polo Serra",lastAccess:954000,grade:4.9,completed:2,missing:[103]},
      {id:9021,name:"Vitória Sales",group:"Polo Centro",lastAccess:7200,grade:9.6,completed:6,missing:[]},
      {id:9022,name:"Wesley Cruz",group:"Polo Serra",lastAccess:176400,grade:5.8,completed:3,missing:[]},
    ],
  };
}
