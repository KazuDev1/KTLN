/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements. See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership. The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
package org.apache.fineract.portfolio.creditscorecard.data;

import java.io.Serializable;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Map;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecard;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecardFields;

public class MLScorecardData implements Serializable {

    private final Long id;
    private final Integer age;
    private final String sex;
    private final String job;
    private final String housing;
    private final BigDecimal creditAmount;
    private final Integer duration;
    private final String purpose;

    private final String risk;
    private final BigDecimal accuracy;

    private final Collection<Map<String, Object>> scoringModels;

    private final Collection<Map<String, Object>> jobOptions;
    private final Collection<Map<String, Object>> genderOptions;
    private final Collection<Map<String, Object>> purposeOptions;
    private final Collection<Map<String, Object>> housingOptions;

    public MLScorecardData(Long id, Integer age, String sex, String job, String housing, BigDecimal creditAmount, Integer duration,
            String purpose, String risk, BigDecimal accuracy, Collection<Map<String, Object>> scoringModels,
            Collection<Map<String, Object>> jobOptions, Collection<Map<String, Object>> genderOptions,
            Collection<Map<String, Object>> purposeOptions, Collection<Map<String, Object>> housingOptions) {
        this.id = id;
        this.age = age;
        this.sex = sex;
        this.job = job;
        this.housing = housing;
        this.creditAmount = creditAmount;
        this.duration = duration;
        this.purpose = purpose;

        this.risk = risk;
        this.accuracy = accuracy;

        this.jobOptions = jobOptions;
        this.genderOptions = genderOptions;
        this.purposeOptions = purposeOptions;
        this.housingOptions = housingOptions;
        this.scoringModels = scoringModels;
    }

    public static MLScorecardData instance(final MLScorecard sc) {
        final MLScorecardFields scf = sc.getScorecardFields();

        final Collection<Map<String, Object>> scoringModels = null;

        final Collection<Map<String, Object>> jobOptions = null;
        final Collection<Map<String, Object>> genderOptions = null;
        final Collection<Map<String, Object>> purposeOptions = null;
        final Collection<Map<String, Object>> housingOptions = null;

        return new MLScorecardData(sc.getId(), scf.getAge(), scf.getSex(), scf.getJob(), scf.getHousing(), scf.getCreditAmount(),
                scf.getDuration(), scf.getPurpose(), sc.getPredictedRisk(), sc.getAccuracy(), scoringModels, jobOptions, genderOptions,
                purposeOptions, housingOptions);
    }

    public static MLScorecardData template() {

        final Long id = null;
        final Integer age = null;
        final String sex = null;
        final String job = null;
        final String housing = null;

        final BigDecimal creditAmount = null;
        final Integer duration = null;
        final String purpose = null;

        final String risk = null;
        final BigDecimal accuracy = null;

        final Collection<Map<String, Object>> scoringModels = new ArrayList<>(
                Arrays.asList(
                        Map.of("code", "VietnamBankChurnClassifierV3", "value", "Vietnam Bank Churn Classifier V3"),
                        Map.of("code", "RandomForestClassifier", "value", "Random Forest Classifier"),
                        Map.of("code", "GradientBoostClassifier", "value", "Gradient Boost Classifier"),
                        Map.of("code", "SVC", "value", "SVC"), Map.of("code", "MLP", "value", "MLP")));

        // Vietnam V3 occupation options - must match Python model's OCCUPATION_VALUES
        final Collection<Map<String, Object>> jobOptions = new ArrayList<>(
                Arrays.asList(
                        Map.of("code", "IT/Developer", "value", "IT / Lập trình viên"),
                        Map.of("code", "Nhân viên văn phòng", "value", "Nhân viên văn phòng"),
                        Map.of("code", "Bác sĩ/Y tá", "value", "Bác sĩ / Y tá"),
                        Map.of("code", "Giáo viên", "value", "Giáo viên"),
                        Map.of("code", "Chủ Doanh nghiệp nhỏ", "value", "Chủ doanh nghiệp nhỏ"),
                        Map.of("code", "Công nhân", "value", "Công nhân"),
                        Map.of("code", "Tài xế", "value", "Tài xế"),
                        Map.of("code", "Nhân viên bán lẻ", "value", "Nhân viên bán lẻ"),
                        Map.of("code", "Nhân viên tiếp thị", "value", "Nhân viên tiếp thị"),
                        Map.of("code", "Nội trợ/Sinh viên", "value", "Nội trợ / Sinh viên")));

        final Collection<Map<String, Object>> purposeOptions = new ArrayList<>(
                Arrays.asList(Map.of("code", "radio/TV", "value", "Radio/TV"), Map.of("code", "repairs", "value", "Repairs"),
                        Map.of("code", "business", "value", "Business"), Map.of("code", "education", "value", "Education"),
                        Map.of("code", "wedding", "value", "Wedding"), Map.of("code", "renewable_energy", "value", "Renewable Energy"),
                        Map.of("code", "house", "value", "House"), Map.of("code", "car", "value", "Car"),
                        Map.of("code", "medical", "value", "Medical"), Map.of("code", "other", "value", "Other")));

        final Collection<Map<String, Object>> housingOptions = new ArrayList<>(Arrays.asList(Map.of("code", "OWN", "value", "Own"),
                Map.of("code", "RENT", "value", "Rent"), Map.of("code", "MORTGAGE", "value", "Mortgage")));

        final Collection<Map<String, Object>> genderOptions = new ArrayList<>(
                Arrays.asList(Map.of("code", "male", "value", "Nam"), Map.of("code", "female", "value", "Nữ")));

        return new MLScorecardData(id, age, sex, job, housing, creditAmount, duration, purpose, risk, accuracy, scoringModels, jobOptions,
                genderOptions, purposeOptions, housingOptions);
    }

    public Collection<Map<String, Object>> getScoringModels() {
        return scoringModels;
    }

    public Collection<Map<String, Object>> getJobOptions() {
        return jobOptions;
    }

    public Collection<Map<String, Object>> getGenderOptions() {
        return genderOptions;
    }

    public Collection<Map<String, Object>> getPurposeOptions() {
        return purposeOptions;
    }

    public Collection<Map<String, Object>> getHousingOptions() {
        return housingOptions;
    }

    public Long getId() {
        return id;
    }

    public Integer getAge() {
        return age;
    }

    public String getSex() {
        return sex;
    }

    public String getJob() {
        return job;
    }

    public String getHousing() {
        return housing;
    }

    public BigDecimal getCreditAmount() {
        return creditAmount;
    }

    public Integer getDuration() {
        return duration;
    }

    public String getPurpose() {
        return purpose;
    }

    public String getRisk() {
        return risk;
    }

    public BigDecimal getAccuracy() {
        return accuracy;
    }

    /**
     * Returns the score (probability) from ML prediction.
     * This is an alias for getAccuracy() since accuracy field stores the probability/confidence score (0.0 to 1.0)
     * from the ML service.
     *
     * @return The prediction score/probability
     */
    public BigDecimal getScore() {
        return accuracy;
    }
}
