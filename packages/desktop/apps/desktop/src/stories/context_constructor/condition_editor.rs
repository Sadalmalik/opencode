//! `Context Constructor/Condition editor`: declarative JSON, a JS expression, and a visual builder
//! for the same condition, each beside its evaluation and reasons.

use opencode_ui::palette::{Pal, kit};
use opencode_ui::scroller::{self, Bar};
use opencode_ui::widgets::button;
use rune::{Color, Direction, El, col, el, icon, row, text};
use rune_kit::ButtonVariant;
use rune_theme_opencode::icons as ic;

use super::shared::{self, Section};
use crate::App;

pub const VARIANTS: &[(&str, usize)] = &[
    ("Declarative JSON", 0),
    ("JavaScript expression", 1),
    ("Visual builder", 2),
];

const JSON_CONDITION: &str = r#"{
  "all": [
    { "flag": "full_codemode" },
    {
      "any": [
        { "tool": "execute" },
        { "model": { "provider": "openai" } }
      ]
    },
    { "not": { "env": { "git": true } } }
  ]
}"#;

const JS_CONDITION: &str = r#"// tools, flags, model, env, and agent are in scope
flags.has("full_codemode") &&
  (tools.has("execute") || model.provider === "openai") &&
  !env.git"#;

const JSON_REASON: &str = "all: flag \"full_codemode\" is enabled; any: tool \"execute\" is available; model provider \"openai\" does not match \"anthropic\"; not: env git is false (expected true)";

const JS_REASON: &str = "expression evaluated to true: flags.has(\"full_codemode\") = true, tools.has(\"execute\") = true, model.provider === \"openai\" = false, !env.git = true";

struct EvalRow {
    label: &'static str,
    met: bool,
    reason: &'static str,
    depth: u8,
}

const EVALS: &[EvalRow] = &[
    EvalRow { label: "flag full_codemode", met: true, reason: "flag \"full_codemode\" is enabled", depth: 0 },
    EvalRow { label: "any", met: true, reason: "any: one of 2 branches matched", depth: 0 },
    EvalRow { label: "tool execute", met: true, reason: "tool \"execute\" is available", depth: 1 },
    EvalRow {
        label: "model openai",
        met: false,
        reason: "model provider \"openai\" does not match \"anthropic\"",
        depth: 1,
    },
    EvalRow { label: "not env git=true", met: true, reason: "not: env git is false (expected true)", depth: 0 },
];

pub fn view(s: &App, p: &Pal) -> El {
    let variant = *s.fixture_run.variant;
    let actions = row()
        .gap(8.0)
        .center_y()
        .child(shared::neutral_badge(p, "block: execution-style"))
        .child(button("Save condition", ButtonVariant::Contrast).build(&kit(p)));
    let header = shared::header(
        p,
        "Condition editor",
        "Decide when a context block or alternative branch applies. Conditions evaluate before any block is rendered.",
        actions,
    );
    let content = row()
        .w_full()
        .items_start()
        .gap(16.0)
        .padding(20.0)
        .child(editor_card(p, variant))
        .child(eval_card(p, variant));
    let viewport = col().w_full().grow(1.0).shrink().min_h(0.0);
    let body = scroller::scroller("cc-condition-scroll").bar(Bar::ScrollView).build::<App>(p, viewport, content);
    shared::page(p, "cc-condition-editor", Section::Conditions, header, body)
}

fn editor_card(p: &Pal, variant: usize) -> El {
    let body = match variant {
        1 => js_body(p),
        2 => visual_body(p),
        _ => json_body(p),
    };
    col()
        .key("cc-condition-card")
        .grow(1.0)
        .shrink()
        .min_w(0.0)
        .radius(10.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(
            row()
                .w_full()
                .px(14.0)
                .py(10.0)
                .gap(8.0)
                .center_y()
                .child(icon(&ic::CODE, 16.0).color(p.icon_muted))
                .child(text("Condition").font(shared::HEADING).color(p.text))
                .child(shared::neutral_badge(p, "execution-style"))
                .child(rune::spacer())
                .child(mode_tabs(p, variant)),
        )
        .child(shared::rule(p))
        .child(col().w_full().padding(14.0).gap(12.0).child(body))
}

fn mode_tabs(p: &Pal, active: usize) -> El {
    let labels = [("JSON", 0), ("JS", 1), ("Visual", 2)];
    row()
        .gap(2.0)
        .padding(2.0)
        .radius(6.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .children(labels.into_iter().map(|(label, index)| {
            let on = index == active;
            row()
                .h(22.0)
                .px(8.0)
                .center_y()
                .radius(4.0)
                .fill(if on { p.layer3 } else { Color::TRANSPARENT })
                .child(
                    text(label)
                        .font(if on { shared::SMALL_MED } else { shared::SMALL })
                        .color(if on { p.text } else { p.muted }),
                )
        }))
}

fn json_body(p: &Pal) -> El {
    col()
        .w_full()
        .gap(10.0)
        .child(
            row()
                .gap(6.0)
                .center_y()
                .child(text("Declarative JSON").font(shared::SMALL_MED).color(p.text))
                .child(text("· evaluated by Profile.evaluate").font(shared::SMALL).color(p.faint)),
        )
        .child(shared::code_block(p, JSON_CONDITION))
        .child(
            text("JSONC supports all, any, not, flag, tool, model, env, and agent predicates.")
                .font(shared::SMALL)
                .color(p.muted)
                .wrap(),
        )
}

fn js_body(p: &Pal) -> El {
    col()
        .w_full()
        .gap(10.0)
        .child(
            row()
                .gap(6.0)
                .center_y()
                .child(text("JavaScript expression").font(shared::SMALL_MED).color(p.text))
                .child(text("· advanced").font(shared::SMALL).color(p.warning)),
        )
        .child(shared::code_block(p, JS_CONDITION))
        .child(
            text("Evaluated with tools, flags, model, env, and agent in scope. Thrown errors evaluate to false.")
                .font(shared::SMALL)
                .color(p.muted)
                .wrap(),
        )
}

fn visual_body(p: &Pal) -> El {
    col()
        .w_full()
        .gap(10.0)
        .child(
            row()
                .gap(6.0)
                .center_y()
                .child(text("Visual builder").font(shared::SMALL_MED).color(p.text))
                .child(text("· AND / OR / NOT groups").font(shared::SMALL).color(p.faint)),
        )
        .child(group(
            p,
            "ALL",
            "every condition must pass",
            true,
            vec![
                leaf_row(p, "FLAG", "full_codemode", true, "flag \"full_codemode\" is enabled"),
                group(
                    p,
                    "ANY",
                    "at least one branch must pass",
                    true,
                    vec![
                        leaf_row(p, "TOOL", "execute", true, "tool \"execute\" is available"),
                        leaf_row(
                            p,
                            "MODEL",
                            "provider = \"openai\"",
                            false,
                            "model provider \"openai\" does not match \"anthropic\"",
                        ),
                    ],
                ),
                group(
                    p,
                    "NOT",
                    "negates its child",
                    true,
                    vec![leaf_row(p, "ENV", "git = true", false, "env git is false (expected true)")],
                ),
            ],
        ))
}

fn group(p: &Pal, label: &str, meta: &str, met: bool, children: Vec<El>) -> El {
    let badge = if met {
        shared::accent_badge(p, label)
    } else {
        shared::neutral_badge(p, label)
    };
    col()
        .w_full()
        .gap(6.0)
        .padding(10.0)
        .radius(8.0)
        .fill(p.bg_deep)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(
            row()
                .w_full()
                .gap(6.0)
                .center_y()
                .child(badge)
                .child(text(meta).font(shared::SMALL).color(p.faint))
                .child(rune::spacer())
                .child(shared::result_badge(p, met, "met", "not met")),
        )
        .child(
            col()
                .w_full()
                .gap(6.0)
                .pl(10.0)
                .border_sides([0.0, 0.0, 0.0, 1.0], p.border)
                .children(children),
        )
}

fn leaf_row(p: &Pal, kind: &str, label: &str, met: bool, reason: &str) -> El {
    let ink = match kind {
        "FLAG" => p.warning,
        "TOOL" => p.success,
        "MODEL" => p.accent,
        _ => p.info,
    };
    let kind_chip = row()
        .h(18.0)
        .px(5.0)
        .center_y()
        .radius(4.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(text(kind).font(shared::LABEL).color(ink));
    row()
        .w_full()
        .gap(8.0)
        .items_start()
        .padding(8.0)
        .radius(6.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(if met { p.border_muted } else { p.danger.alpha(0.45) }))
        .child(kind_chip)
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(
                    row()
                        .w_full()
                        .gap(6.0)
                        .center_y()
                        .child(text(label).font(shared::CODE).color(if met { p.text } else { p.muted }).truncate())
                        .child(rune::spacer())
                        .child(shared::result_badge(p, met, "met", "not met")),
                )
                .child(text(reason).font(shared::SMALL).color(p.faint).wrap()),
        )
}

fn eval_card(p: &Pal, variant: usize) -> El {
    let reason = if variant == 1 { JS_REASON } else { JSON_REASON };
    let hero = row()
        .w_full()
        .gap(8.0)
        .items_center()
        .child(el().size(8.0, 8.0).radius(4.0).fill(p.success))
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(2.0)
                .child(text("Condition met").font(shared::BODY_MED).color(p.text))
                .child(
                    text("Block \"Execution style\" is included")
                        .font(shared::SMALL)
                        .color(p.muted)
                        .wrap(),
                ),
        );
    let context = col()
        .w_full()
        .gap(6.0)
        .child(
            row()
                .w_full()
                .gap(8.0)
                .items_start()
                .child(text("Context").font(shared::LABEL).color(p.faint))
                .child(shared::neutral_badge(p, "viewport")),
        )
        .child(kv(p, "Flags", "full_codemode · skills"))
        .child(kv(p, "Tools", "execute · read · edit · +7 more"))
        .child(kv(p, "Model", "anthropic / claude-sonnet-4-5"))
        .child(kv(p, "Env", "local · win32 · not a git repo"))
        .child(kv(p, "Agent", "build · profile permissions applied"));
    let evals = col()
        .w_full()
        .gap(8.0)
        .child(text("Predicates").font(shared::LABEL).color(p.faint))
        .children(EVALS.iter().map(|item| eval_row(p, item)));
    col()
        .key("cc-eval-card")
        .w(330.0)
        .shrink()
        .radius(10.0)
        .fill(p.layer1)
        .box_shadow(Pal::ring_in(p.border_muted))
        .child(
            row()
                .w_full()
                .px(14.0)
                .py(10.0)
                .gap(8.0)
                .center_y()
                .child(icon(&ic::CIRCLE_CHECK, 16.0).color(p.success))
                .child(text("Evaluation").font(shared::HEADING).color(p.text))
                .child(rune::spacer())
                .child(shared::result_badge(p, true, "included", "excluded")),
        )
        .child(shared::rule(p))
        .child(
            col()
                .w_full()
                .padding(14.0)
                .gap(12.0)
                .child(hero)
                .child(shared::rule(p))
                .child(context)
                .child(shared::rule(p))
                .child(evals)
                .child(shared::rule(p))
                .child(
                    col()
                        .w_full()
                        .gap(4.0)
                        .child(text("Reason").font(shared::LABEL).color(p.faint))
                        .child(shared::code_block(p, reason)),
                ),
        )
}

fn kv(p: &Pal, label: &str, value: &str) -> El {
    row()
        .w_full()
        .gap(8.0)
        .items_start()
        .child(text(label).font(shared::SMALL).color(p.faint).w(46.0))
        .child(
            text(value.to_owned())
                .font(shared::CODE_SMALL)
                .color(p.muted)
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .wrap_anywhere()
                .dir(Direction::Ltr),
        )
}

fn eval_row(p: &Pal, item: &EvalRow) -> El {
    let dot = el()
        .size(6.0, 6.0)
        .radius(3.0)
        .fill(if item.met { p.success } else { p.danger })
        .mt(5.0);
    let label = text(item.label)
        .font(shared::CODE_SMALL)
        .color(if item.met { p.text } else { p.muted })
        .grow(1.0)
        .shrink()
        .min_w(0.0)
        .truncate();
    row()
        .w_full()
        .gap(6.0)
        .items_start()
        .pl(item.depth as f32 * 12.0)
        .child(dot)
        .child(
            col()
                .grow(1.0)
                .shrink()
                .min_w(0.0)
                .gap(1.0)
                .child(
                    row()
                        .w_full()
                        .gap(6.0)
                        .center_y()
                        .child(label)
                        .child(shared::result_badge(p, item.met, "met", "not met")),
                )
                .child(
                    text(item.reason.to_owned())
                        .font(shared::SMALL)
                        .color(p.faint)
                        .wrap(),
                ),
        )
}
