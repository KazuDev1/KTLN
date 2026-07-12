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

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;
import lombok.Builder;
import lombok.Data;
import org.apache.fineract.portfolio.creditscorecard.domain.MLScorecardFields;

/**
 * Request DTO for Credit Scorecard ML prediction API
 */
@Data
@Builder
public class CreditScoreRequest {

    // API parameters
    private String classifier;
    private String dataset;
    private String modelVersion;

    // Feature fields for ML model
    private MLScorecardFields features;

    /**
     * Converts this request to a Map suitable for JSON serialization
     * Supports both German Credit Dataset (legacy) and Vietnam Credit Scoring Model
     *
     * @return Map of feature names to values
     * @throws IllegalArgumentException if features is null or all fields are null
     */
    public Map<String, Object> toFeatureMap() {
        Map<String, Object> featureMap = new HashMap<>();

        if (features == null) {
            throw new IllegalArgumentException("Features cannot be null. Required fields for Vietnam model: loan_amnt, annual_inc, dti, purpose");
        }

        // Check if this is Vietnam model based on classifier or dataset
        // Always use Vietnam model if classifier contains "Vietnam" or dataset is "vietnam"
        boolean isVietnamModel = (classifier != null && classifier.contains("Vietnam")) 
                                  || (dataset != null && dataset.equals("vietnam"))
                                  || features.getLoanAmnt() != null;
        
        if (isVietnamModel) {
            // Vietnam Credit Scoring Model fields
            // Required fields (4 fields)
            addIfNotNull(featureMap, "loan_amnt", features.getLoanAmnt());
            addIfNotNull(featureMap, "annual_inc", features.getAnnualInc());
            addIfNotNull(featureMap, "dti", features.getDti());
            addIfNotNull(featureMap, "purpose", features.getPurpose());
            
            // Recommended fields (5 fields)
            addIfNotNull(featureMap, "term", features.getTerm());
            addIfNotNull(featureMap, "emp_length", features.getEmpLength());
            addIfNotNull(featureMap, "home_ownership", features.getHomeOwnership());
            addIfNotNull(featureMap, "delinq_2yrs", features.getDelinq2yrs());
            addIfNotNull(featureMap, "verification_status", features.getVerificationStatus());
            
            // Optional fields (15 fields)
            addIfNotNull(featureMap, "int_rate", features.getIntRate());
            addIfNotNull(featureMap, "installment", features.getInstallment());
            addIfNotNull(featureMap, "open_acc", features.getOpenAcc());
            addIfNotNull(featureMap, "pub_rec", features.getPubRec());
            addIfNotNull(featureMap, "revol_util", features.getRevolUtil());
            addIfNotNull(featureMap, "total_acc", features.getTotalAcc());
            addIfNotNull(featureMap, "inq_last_6mths", features.getInqLast6mths());
            addIfNotNull(featureMap, "revol_bal", features.getRevolBal());
            addIfNotNull(featureMap, "mort_acc", features.getMortAcc());
            addIfNotNull(featureMap, "acc_open_past_24mths", features.getAccOpenPast24mths());
            addIfNotNull(featureMap, "pct_tl_nvr_dlq", features.getPctTlNvrDlq());
            addIfNotNull(featureMap, "num_accts_ever_120_pd", features.getNumAcctsEver120pd());
            addIfNotNull(featureMap, "tot_cur_bal", features.getTotCurBal());
            addIfNotNull(featureMap, "total_rev_hi_lim", features.getTotalRevHiLim());
            addIfNotNull(featureMap, "collections_12_mths_ex_med", features.getCollections12MthsExMed());
            
            // Vietnam Bank Churn V3 specific fields
            // Note: Python expects 'gender' not 'sex', 'occupation' not 'job'
            addIfNotNull(featureMap, "age", features.getAge());
            addIfNotNull(featureMap, "gender", features.getSex());  // Map sex -> gender
            addIfNotNull(featureMap, "occupation", features.getJob());  // Map job -> occupation
            addIfNotNull(featureMap, "monthly_ir", features.getMonthlyIr());
            addIfNotNull(featureMap, "balance", features.getBalance());
            
            // Digital Footprint V1 fields
            addIfNotNull(featureMap, "battery_level", features.getBatteryLevel());
            addIfNotNull(featureMap, "connection_type", features.getConnectionType());
            addIfNotNull(featureMap, "submission_hour", features.getSubmissionHour());
            addIfNotNull(featureMap, "location_match", features.getLocationMatch());
            addIfNotNull(featureMap, "device_score", features.getDeviceScore());
            
            // Validate required fields for Vietnam model
            if (features.getLoanAmnt() == null || features.getAnnualInc() == null 
                || features.getDti() == null || features.getPurpose() == null) {
                throw new IllegalArgumentException("Vietnam model requires: loan_amnt, annual_inc, dti, purpose");
            }
        } else if (dataset != null && dataset.equals("vn_digital_footprint")) {
             // Digital Footprint Model
             addIfNotNull(featureMap, "battery_level", features.getBatteryLevel());
             addIfNotNull(featureMap, "connection_type", features.getConnectionType());
             addIfNotNull(featureMap, "submission_hour", features.getSubmissionHour());
             addIfNotNull(featureMap, "location_match", features.getLocationMatch());
             addIfNotNull(featureMap, "device_score", features.getDeviceScore());
        } else {
            // Legacy German Credit Dataset fields
            addIfNotNull(featureMap, "age", features.getAge());
            addIfNotNull(featureMap, "sex", features.getSex());
            addIfNotNull(featureMap, "job", features.getJob());
            addIfNotNull(featureMap, "housing", features.getHousing());
            addIfNotNull(featureMap, "credit_amount", features.getCreditAmount());
            addIfNotNull(featureMap, "duration", features.getDuration());
            addIfNotNull(featureMap, "purpose", features.getPurpose());
        }

        // Validate that at least some fields are present
        if (featureMap.isEmpty()) {
            throw new IllegalArgumentException("All feature fields are null. For Vietnam model, provide: loan_amnt, annual_inc, dti, purpose. For German model, provide: age, sex, job, housing, credit_amount, duration, purpose");
        }

        return featureMap;
    }

    private void addIfNotNull(Map<String, Object> map, String key, Object value) {
        if (value != null) {
            if (value instanceof BigDecimal) {
                map.put(key, ((BigDecimal) value).doubleValue());
            } else {
                map.put(key, value);
            }
        }
    }
}
