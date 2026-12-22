import { Backup } from "./Backup";
import { View, Text, Scroll } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { bookLabel } from "../core/identity";
import { Plans } from "./Plans";
import { PlanHistory } from "./PlanHistory";
import { ModelPage } from "../settings/Models";
import { Listening } from "../settings/Listening";
import { launch } from "../state/commands";
import { CoverStudio } from "./CoverStudio";

type Props = { app: ApplicationState };
export function FeaturePage(p: Props) {
  const { app } = p,
    { homePage, enter } = app.navigation;
  const section = () => homePage() || app.navigation.section();
  const { data, b, c } = app.session;
  return (
    <View class="flex-1 gap-3">
      {!homePage() ? (
        <View class="flex-row items-center gap-2">
          <Text class="text-xl flex-1 font-bold text-[#27251f] dark:text-[#faf7ef]">
            {section()}
          </Text>
          <Action label="返回正文" run={enter} />
        </View>
      ) : null}
      <Scroll class="flex-1">
        <View class="gap-3 pb-8">
          {!homePage() && section() !== "工作流历史" ? (
            <Text class="text-sm text-[#696356] dark:text-[#d8d6ca]">
              当前作品 · {bookLabel(data(), b())}
              {section() === "听书" ? " / " + c().title : ""}
            </Text>
          ) : null}
          {section() === "听书" ? (
            <Listening app={app} />
          ) : section() === "备份与恢复" ? (
            <Backup app={app} />
          ) : section() === "工作流历史" ? (
            <PlanHistory app={app} />
          ) : section() === "工作流建书" ? (
            <View class="gap-2">
              {!homePage() ? (
                <Action
                  label="查看工作流历史"
                  run={() => launch(app, "工作流历史", true)}
                />
              ) : null}
              <Plans app={app} />
            </View>
          ) : section() === "封面制作" ? (
            <CoverStudio app={app} />
          ) : (
            <ModelPage app={app} />
          )}
        </View>
      </Scroll>
    </View>
  );
}
